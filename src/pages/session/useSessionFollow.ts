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
  isRelay: () => boolean
  /** 中继链路没有流式通道，切到轮询时通知页面更新模式标记。 */
  onRelayMode: () => void
  /** 停止连接时顺带清理临时状态（例如流式气泡）。 */
  onStop: () => void
}

/**
 * 会话实时连接与兜底轮询：SSE 负责 token 级增量，断开/中继时退回定时拉取。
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
  // 中继地址没有流式通道，只能靠轮询；空闲时放慢到 2 秒，运行中回到 1 秒。
  let pollDelayMs = 1_000

  function startPolling(delay = 1_000): void {
    if (pollTimer) {
      if (pollDelayMs === delay) return
      clearInterval(pollTimer)
      pollTimer = null
    }
    // 桌面端是流式推送；Gateway 只暴露 timeline 快照，用轮询接近流式观感。
    // 中继链路上空闲时放慢到 2 秒，少和健康检查、发送请求抢通道。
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
    if (follow !== null || sessionId.value === '') return
    // 中继地址没有流式通道：follow 会被整包缓冲，25 秒后才以错误结束，
    // 既拿不到增量，又占住一条桌面端中继通道。这里直接退回轮询。
    if (options.isRelay()) {
      options.onRelayMode()
      startPolling(running.value ? 1_000 : 2_000)
      return
    }
    followStopped = false
    follow = followGatewaySession(sessionId.value, {
      onOpen: () => {
        followRetryDelay = 1_000
        // 断线重连后状态可能已经翻篇（期间漏了 turn/end）：拉一次 state 对账，
        // 避免「正在执行」的计时一直往上涨。
        if (options.isLoaded()) options.refresh(true)
      },
      onSnapshot: options.onSnapshot,
      onEvent: options.onEvent,
      onAssistantStream: options.onAssistantStream,
      onError: () => {
        follow = null
        scheduleFollowReconnect()
      },
      onClose: () => {
        follow = null
        scheduleFollowReconnect()
      },
    }, { maxMessages: 30, ...options.addressOptions() })
  }

  function stopFollowing(): void {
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