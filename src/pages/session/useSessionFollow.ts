import { watch, type Ref } from 'vue'
import type { GatewayTimelineItem } from '@/api/gateway'
import {
  followGatewaySession,
  type GatewayAssistantStreamFrame,
  type GatewayFollowHandle,
  type GatewayFollowSnapshot,
} from '@/api/gateway-follow'

/** 运行中超过这么久没有任何业务事件，就主动刷新一次状态，确认不是流静默失联。 */
export const FOLLOW_IDLE_PROBE_MS = 25_000
/** 第一次探测没有结论时，缩短间隔再确认一次。 */
export const FOLLOW_STALL_RECHECK_MS = 8_000
/** 连续两次刷新都失败才判定连接半开，重连 SSE 并恢复轮询。 */
export const FOLLOW_STALL_LIMIT = 2

interface SessionFollowOptions {
  sessionId: Ref<string>
  running: Ref<boolean>
  isLoaded: () => boolean
  /** 主动刷新一次状态；返回 true 表示拿到的新数据让时间线/运行态发生了变化。 */
  refresh: (force?: boolean) => Promise<boolean> | void
  onSnapshot: (snapshot: GatewayFollowSnapshot) => void
  onEvent: (item: GatewayTimelineItem) => void
  onAssistantStream: (frame: GatewayAssistantStreamFrame) => void
  addressOptions: () => { parentSessionId?: string; mode?: 'one-shot' | 'continuable' | 'unknown' }
  isVisible: () => boolean
  onFallback: (active: boolean) => void
  /** 停止连接时顺带清理临时状态（例如流式气泡）。 */
  onStop: () => void
}

/**
 * 会话实时连接与兜底轮询：SSE 负责 token 级增量，断开时退回定时拉取。
 * 消息合并仍由页面处理，这里只负责连接生命周期和重连退避。
 */
export function useSessionFollow(options: SessionFollowOptions) {
  const { sessionId, running } = options
  let pollTimer: ReturnType<typeof setInterval> | null = null
  // SSE 长连接负责 token 级增量；断开时退回 1s 轮询，保证最终时间线仍然完整。
  let follow: GatewayFollowHandle | null = null
  let followStopped = true
  let followRetryTimer: ReturnType<typeof setTimeout> | null = null
  let followRetryDelay = 1_000
  let generation = 0
  let pollDelayMs = 1_000
  // 页面级看门狗：传输层的空闲超时只在「连心跳都收不到」时触发；
  // 心跳正常但业务事件静默失联（例如 turn/end 丢失）时，running 会永远为 true，
  // 这时需要主动 refresh 对账，必要时重连并恢复轮询。
  let followLive = false
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null
  let stallCount = 0
  let activitySeq = 0
  let probing = false
  let probeEpoch = 0

  function clearWatchdog(): void {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer)
      watchdogTimer = null
    }
  }

  function armWatchdog(delay = FOLLOW_IDLE_PROBE_MS): void {
    clearWatchdog()
    if (followStopped || !followLive || !running.value) return
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null
      void runIdleProbe()
    }, delay)
  }

  async function runIdleProbe(): Promise<void> {
    if (followStopped || !followLive || !running.value || probing) return
    probing = true
    const epoch = ++probeEpoch
    const attempt = generation
    const before = activitySeq
    let changed = false
    try {
      changed = (await options.refresh(true)) === true
    } catch {
      changed = false
    } finally {
      if (epoch === probeEpoch) probing = false
    }
    if (epoch !== probeEpoch) return
    // 探测期间会话被切走/连接已重建：结果作废，由新的连接负责。
    if (followStopped || attempt !== generation || !followLive) return
    if (!running.value) {
      stallCount = 0
      return
    }
    // 探测期间流本身推来了事件，说明连接是活的。
    if (activitySeq !== before) {
      stallCount = 0
      armWatchdog()
      return
    }
    // 主动刷新拿到了新数据但流没有推事件：流已经半开，立即重连。
    if (changed) {
      stallCount = 0
      reconnect()
      return
    }
    stallCount += 1
    if (stallCount >= FOLLOW_STALL_LIMIT) {
      stallCount = 0
      reconnect()
      return
    }
    armWatchdog(FOLLOW_STALL_RECHECK_MS)
  }

  /** 静默失联后的恢复：停掉当前 SSE，先恢复轮询兜底，再按退避重连。 */
  function reconnect(): void {
    if (followStopped) return
    generation++
    followLive = false
    clearWatchdog()
    follow?.stop()
    follow = null
    options.onFallback(true)
    startPolling(running.value ? 1_000 : 2_000)
    scheduleFollowReconnect()
  }

  function startPolling(delay = 1_000): void {
    if (!options.isVisible()) return
    if (pollTimer) {
      if (pollDelayMs === delay) return
      clearInterval(pollTimer)
      pollTimer = null
    }
    pollDelayMs = delay
    pollTimer = setInterval(() => void options.refresh(), delay)
  }

  function stopPolling(): void {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  function scheduleFollowReconnect(): void {
    if (followStopped || followRetryTimer !== null) return
    followRetryTimer = setTimeout(() => {
      followRetryTimer = null
      startFollowing()
    }, followRetryDelay)
    followRetryDelay = Math.min(followRetryDelay * 2, 10_000)
  }

  function startFollowing(): void {
    if (follow || followRetryTimer || !options.isVisible() || !sessionId.value) return
    followStopped = false
    followLive = false
    stallCount = 0
    probeEpoch += 1
    probing = false
    clearWatchdog()
    const attempt = ++generation
    const id = sessionId.value
    const current = () => attempt === generation && !followStopped && options.isVisible() && id === sessionId.value
    // 仅拿到 HTTP 头并不代表代理能透传流。收到首个业务事件才退出轮询。
    let live = false
    const fallback = () => {
      options.onFallback(true)
      startPolling(running.value ? 1_000 : 2_000)
    }
    const received = () => {
      if (!current()) return false
      activitySeq += 1
      stallCount = 0
      if (!live) {
        live = true
        followLive = true
        followRetryDelay = 1_000
        options.onFallback(false)
        stopPolling()
        if (options.isLoaded()) options.refresh(true)
      }
      armWatchdog()
      return true
    }
    const disconnected = () => {
      if (!current()) return
      reconnect()
    }
    fallback()
    const handle = followGatewaySession(id, {
      onSnapshot: (snapshot) => { if (received()) options.onSnapshot(snapshot) },
      onEvent: (item) => { if (received()) options.onEvent(item) },
      onAssistantStream: (frame) => { if (received()) options.onAssistantStream(frame) },
      onError: disconnected,
      onClose: disconnected,
    }, { maxMessages: 30, ...options.addressOptions() })
    if (current()) follow = handle
    else handle.stop()
  }

  function stopFollowing(): void {
    generation++
    stopPolling()
    followRetryDelay = 1_000
    clearWatchdog()
    followLive = false
    stallCount = 0
    probeEpoch += 1
    probing = false

    followStopped = true
    if (followRetryTimer !== null) {
      clearTimeout(followRetryTimer)
      followRetryTimer = null
    }
    follow?.stop()
    follow = null
    options.onStop()
  }

  // 会话从空闲转为运行中时开始看门狗；结束后不再探测。
  watch(running, (value) => {
    if (value) armWatchdog()
    else {
      clearWatchdog()
      stallCount = 0
    }
  })

  return { startPolling, stopPolling, startFollowing, stopFollowing }
}
