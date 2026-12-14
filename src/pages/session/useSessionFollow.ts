import type { Ref } from 'vue'
import type { GatewayTimelineItem } from '@/api/gateway'
import {
  followGatewaySession,
  type GatewayAssistantStreamFrame,
  type GatewayFollowHandle,
  type GatewayFollowSnapshot,
} from '@/api/gateway-follow'

interface SessionFollowOptions {
  sessionId: Ref<string>
  running: Ref<boolean>
  isLoaded: () => boolean
  refresh: (force?: boolean) => void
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
      if (!live) {
        live = true
        followRetryDelay = 1_000
        options.onFallback(false)
        stopPolling()
        if (options.isLoaded()) options.refresh(true)
      }
      return true
    }
    const disconnected = () => {
      if (!current()) return
      generation++
      follow?.stop()
      follow = null
      fallback()
      scheduleFollowReconnect()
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

    followStopped = true
    if (followRetryTimer !== null) {
      clearTimeout(followRetryTimer)
      followRetryTimer = null
    }
    follow?.stop()
    follow = null
    options.onStop()
  }

  return { startPolling, stopPolling, startFollowing, stopFollowing }
}