import { gatewayBaseUrl, type GatewayTimelineItem } from '@/api/gateway'
import { currentBinding } from '@/services/bindings'

/** 网关 follow 端点推回来的稳定帧。 */
export interface GatewayFollowSnapshot {
  cursor: number
  hasMore: boolean
  items: GatewayTimelineItem[]
}

export interface GatewayAssistantStreamFrame {
  type: 'start' | 'chunk' | 'end'
  attemptId?: string
  revision?: number
  index?: number
  chunk?: { type?: string; text?: string; [key: string]: unknown }
  outcome?: { kind?: string; [key: string]: unknown }
}

export interface GatewayFollowHandlers {
  onOpen?: () => void
  onSnapshot: (snapshot: GatewayFollowSnapshot) => void
  onEvent: (item: GatewayTimelineItem) => void
  onAssistantStream: (frame: GatewayAssistantStreamFrame) => void
  onError?: (error: Error) => void
  onClose?: () => void
}

export interface GatewayFollowHandle {
  stop: () => void
}

export interface SseMessage {
  event: string
  data: string
}

/**
 * 增量 SSE 解析器。uni-app 的 chunk 回调不保证一次拿到完整事件，
 * 所以缓冲到空行再解析，不能按 chunk 直接 JSON.parse。
 */
export class SseParser {
  private buffer = ''

  push(text: string): SseMessage[] {
    if (text === '') return []
    this.buffer += text
    // 不同服务端可能发 CRLF；先归一化，块边界跨 chunk 时也不会留下 \r。
    this.buffer = this.buffer.replace(/\r\n/g, '\n')
    const messages: SseMessage[] = []
    let boundary = this.buffer.indexOf('\n\n')
    while (boundary >= 0) {
      const block = this.buffer.slice(0, boundary)
      this.buffer = this.buffer.slice(boundary + 2)
      const message = parseSseBlock(block)
      if (message !== null) messages.push(message)
      boundary = this.buffer.indexOf('\n\n')
    }
    return messages
  }
}

function parseSseBlock(block: string): SseMessage | null {
  let event = 'message'
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  return data.length === 0 ? null : { event, data: data.join('\n') }
}

interface ChunkRequestTask {
  abort: () => void
  onChunkReceived?: (callback: (result: { data: ArrayBuffer }) => void) => number
  onHeadersReceived?: (callback: (result: { statusCode: number }) => void) => number
}

interface PlusRequest {
  readyState?: number
  status?: number
  responseText?: string
  responseType?: string
  timeout?: number
  onreadystatechange?: () => void
  onerror?: () => void
  ontimeout?: () => void
  open: (method: 'GET', url: string) => void
  setRequestHeader: (name: string, value: string) => void
  send: () => void
  abort: () => void
}

type PlusXhrFactory = new () => PlusRequest

/**
 * App 端没有浏览器 fetch，`uni.request` 的 enableChunked 也只在 H5/小程序实现；
 * App 用 5+ 的 plus.net.XMLHttpRequest 在 readyState=3 时增量读 responseText。
 */
function plusXhrFactory(): PlusXhrFactory | null {
  const runtime = (globalThis as {
    plus?: { net?: { XMLHttpRequest?: PlusXhrFactory } }
  }).plus
  return runtime?.net?.XMLHttpRequest ?? null
}

function dispatchMessage(message: SseMessage, handlers: GatewayFollowHandlers): void {
  let payload: unknown
  try {
    payload = JSON.parse(message.data)
  } catch {
    return
  }
  if (payload === null || typeof payload !== 'object') return
  const body = payload as Record<string, unknown>

  if (message.event === 'snapshot') {
    const cursor = typeof body.cursor === 'number' ? body.cursor : 0
    handlers.onSnapshot({
      cursor,
      hasMore: body.hasMore === true,
      items: Array.isArray(body.items) ? (body.items as GatewayTimelineItem[]) : [],
    })
    return
  }

  if (message.event === 'event') {
    const item = body.item
    if (item !== null && typeof item === 'object') handlers.onEvent(item as GatewayTimelineItem)
    return
  }

  if (message.event === 'assistant-stream') {
    const frame = body.frame
    if (frame !== null && typeof frame === 'object') {
      handlers.onAssistantStream(frame as GatewayAssistantStreamFrame)
    }
    return
  }

  if (message.event === 'error') {
    const text = typeof body.message === 'string' ? body.message : '实时连接中断'
    handlers.onError?.(new Error(text))
  }
}

/** 服务端每 15 秒写一次 SSE 注释心跳；45 秒没有任何新数据就判定连接已死。 */
export const FOLLOW_IDLE_TIMEOUT_MS = 45_000

/** 抽成纯函数便于单测：连接是否已经超过空闲阈值。 */
export function followIdleExpired(now: number, lastSeenAt: number, timeoutMs = FOLLOW_IDLE_TIMEOUT_MS): boolean {
  return lastSeenAt > 0 && now - lastSeenAt > timeoutMs
}

function followWithPlus(
  url: string,
  token: string,
  handlers: GatewayFollowHandlers,
): GatewayFollowHandle {
  const factory = plusXhrFactory()
  if (factory === null) throw new Error('plus.net.XMLHttpRequest 不可用')
  const xhr = new factory()
  const parser = new SseParser()
  let stopped = false
  let settled = false
  let offset = 0
  let lastSeenAt = Date.now()
  let pump: ReturnType<typeof setInterval> | null = null

  const stopPump = (): void => {
    if (pump !== null) {
      clearInterval(pump)
      pump = null
    }
  }
  /** 只允许一个终态：超时/出错/正常关闭三选一，避免页面重复重连。 */
  const fail = (error: Error): void => {
    if (settled || stopped) return
    settled = true
    stopped = true
    stopPump()
    try {
      xhr.abort()
    } catch {
      // 基座已经断开时 abort 可能抛错，这里只需要保证回调不再继续。
    }
    handlers.onError?.(error)
  }
  const consume = (): void => {
    try {
      const text = xhr.responseText ?? ''
      if (text.length <= offset) return
      const delta = text.slice(offset)
      offset = text.length
      lastSeenAt = Date.now()
      for (const message of parser.push(delta)) dispatchMessage(message, handlers)
    } catch {
      // 某些 App 基座在连接未就绪时读 responseText 会抛错，等下一次 readyState 再读。
    }
  }

  xhr.open('GET', url)
  xhr.setRequestHeader('Accept', 'text/event-stream')
  xhr.setRequestHeader('Authorization', `Bearer ${token}`)
  xhr.responseType = 'text'
  // 5+ 文档：0 表示永不超时，适合长连接；断线由页面重连兜底。
  xhr.timeout = 0
  xhr.onreadystatechange = () => {
    if (stopped) return
    if (xhr.readyState === 2 || xhr.readyState === 3) {
      if (xhr.readyState === 2 && xhr.status === 200) handlers.onOpen?.()
      lastSeenAt = Date.now()
      consume()
      return
    }
    if (xhr.readyState !== 4) return
    consume()
    stopPump()
    if (settled) return
    settled = true
    const status = xhr.status ?? 0
    if (status >= 200 && status < 300) handlers.onClose?.()
    else handlers.onError?.(new Error(`实时连接失败（HTTP ${status || '网络错误'}）`))
  }
  xhr.onerror = () => fail(new Error('实时连接失败，请检查网络'))
  xhr.ontimeout = () => fail(new Error('实时连接超时'))
  // readyState=3 在部分 Android 基座回调不频繁，定时读增量作为兜底。
  pump = setInterval(() => {
    if (stopped) return
    // 半死连接：TCP 没断、服务端也不再推数据，onclose 永远不触发。
    // 没有这个判断页面会一直显示“正在运行”却不再更新。
    if (followIdleExpired(Date.now(), lastSeenAt)) {
      fail(new Error('实时连接超时'))
      return
    }
    consume()
  }, 120)
  xhr.send()
  return {
    stop: () => {
      stopped = true
      stopPump()
      xhr.abort()
    },
  }
}

/** H5 直接读 fetch 的响应流，避免运行环境把 uni.request 缓冲到响应结束。 */
function followWithFetch(url: string, token: string, handlers: GatewayFollowHandlers): GatewayFollowHandle {
  const controller = new AbortController()
  const parser = new SseParser()
  const decoder = new TextDecoder()
  let lastSeenAt = Date.now()
  const watchdog = setInterval(() => {
    if (followIdleExpired(Date.now(), lastSeenAt)) {
      stop()
      handlers.onError?.(new Error('实时连接超时'))
    }
  }, 1000)
  function stop(): void {
    clearInterval(watchdog)
    controller.abort()
  }
  void (async () => {
    try {
      const response = await fetch(url, {
        headers: { accept: 'text/event-stream', authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
      if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
        throw new Error(`实时连接失败（HTTP ${response.status}）`)
      }
      if (controller.signal.aborted) return
      handlers.onOpen?.()
      const reader = response.body.getReader()
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read()
        if (done || controller.signal.aborted) break
        lastSeenAt = Date.now()
        const text = decoder.decode(value, { stream: true })
        for (const message of parser.push(text)) dispatchMessage(message, handlers)
      }
      if (!controller.signal.aborted) handlers.onClose?.()
    } catch (error) {
      if (!controller.signal.aborted) handlers.onError?.(error instanceof Error ? error : new Error('实时连接失败'))
    } finally {
      stop()
    }
  })()
  return { stop }
}

function followWithUniRequest(
  url: string,
  token: string,
  handlers: GatewayFollowHandlers,
): GatewayFollowHandle {
  const parser = new SseParser()
  const decoder = new TextDecoder()
  let stopped = false
  let settled = false
  let lastSeenAt = Date.now()
  let watchdog: ReturnType<typeof setInterval> | null = null
  let task: ChunkRequestTask | null = null

  const stopWatchdog = (): void => {
    if (watchdog !== null) {
      clearInterval(watchdog)
      watchdog = null
    }
  }
  /** 超时/失败只上报一次，避免 watchdog 与 request 回调叠加触发重复重连。 */
  const fail = (error: Error): void => {
    if (settled || stopped) return
    settled = true
    stopped = true
    stopWatchdog()
    try {
      task?.abort()
    } catch {
      // 请求已经结束时 abort 会抛错，忽略即可。
    }
    handlers.onError?.(error)
  }
  const consume = (chunk: ArrayBuffer): void => {
    if (stopped) return
    lastSeenAt = Date.now()
    const text = decoder.decode(new Uint8Array(chunk), { stream: true })
    for (const message of parser.push(text)) dispatchMessage(message, handlers)
  }

  task = uni.request({
    url,
    method: 'GET',
    timeout: 2_000_000_000,
    responseType: 'text',
    enableChunked: true,
    header: {
      accept: 'text/event-stream',
      authorization: `Bearer ${token}`,
    },
    success: (response) => {
      if (stopped || settled) return
      stopWatchdog()
      settled = true
      if (response.statusCode >= 200 && response.statusCode < 300) handlers.onClose?.()
      else handlers.onError?.(new Error(`实时连接失败（HTTP ${response.statusCode}）`))
    },
    fail: (error) => fail(new Error(error.errMsg || '实时连接失败')),
  }) as unknown as ChunkRequestTask

  task.onHeadersReceived?.((result) => {
    if (stopped || settled) return
    lastSeenAt = Date.now()
    if (result.statusCode >= 200 && result.statusCode < 300) handlers.onOpen?.()
  })
  task.onChunkReceived?.((result) => consume(result.data))
  watchdog = setInterval(() => {
    if (stopped || settled) return
    if (followIdleExpired(Date.now(), lastSeenAt)) fail(new Error('实时连接超时'))
  }, 1000)
  return {
    stop: () => {
      stopped = true
      stopWatchdog()
      task?.abort()
    },
  }
}

/**
 * 打开会话实时流。调用方负责断线重连；stop() 之后不再触发任何回调。
 * H5 走 fetch 响应流，App 走 plus.net.XMLHttpRequest。
 */
export function followGatewaySession(
  sessionId: string,
  handlers: GatewayFollowHandlers,
  options: { maxMessages?: number; parentSessionId?: string; mode?: 'one-shot' | 'continuable' | 'unknown' } = {},
): GatewayFollowHandle {
  const binding = currentBinding()
  if (!binding || sessionId === '') {
    const error = new Error('还没有配对工作台')
    queueMicrotask(() => handlers.onError?.(error))
    return { stop: () => {} }
  }
  const maxMessages = options.maxMessages ?? 30
  const query = [`maxMessages=${maxMessages}`, 'activate=1']
  if (options.parentSessionId) {
    query.push(`parent=${encodeURIComponent(options.parentSessionId)}`)
    if (options.mode) query.push(`mode=${options.mode}`)
  }
  const url = `${gatewayBaseUrl(binding)}/sessions/${encodeURIComponent(sessionId)}/follow?${query.join('&')}`
  try {
    if (plusXhrFactory() !== null) return followWithPlus(url, binding.deviceToken, handlers)
    if (typeof fetch === 'function' && typeof ReadableStream !== 'undefined' && typeof AbortController !== 'undefined') {
      return followWithFetch(url, binding.deviceToken, handlers)
    }
    return followWithUniRequest(url, binding.deviceToken, handlers)
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error))
    queueMicrotask(() => handlers.onError?.(failure))
    return { stop: () => {} }
  }
}
