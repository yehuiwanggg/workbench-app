import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ followGatewaySession: vi.fn() }))

vi.mock('@/api/gateway-follow', () => ({
  followGatewaySession: mocks.followGatewaySession,
}))

import {
  FOLLOW_IDLE_PROBE_MS,
  FOLLOW_STALL_RECHECK_MS,
  useSessionFollow,
} from '../useSessionFollow'

interface FakeHandlers {
  onSnapshot: (snapshot: { cursor: number; hasMore: boolean; items: unknown[] }) => void
  onEvent: (item: unknown) => void
  onAssistantStream: (frame: unknown) => void
  onError?: (error: Error) => void
  onClose?: () => void
}

let handlers: FakeHandlers | null = null
const stop = vi.fn()

function create(options: { running?: boolean; refresh?: () => Promise<boolean>; loaded?: boolean } = {}) {
  const running = ref(options.running ?? true)
  const refresh = vi.fn(options.refresh ?? (async () => false))
  const onFallback = vi.fn()
  const onStop = vi.fn()
  const sessionId = ref('session-1')
  const follow = useSessionFollow({
    sessionId,
    running,
    isLoaded: () => options.loaded ?? true,
    refresh,
    onSnapshot: vi.fn(),
    onEvent: vi.fn(),
    onAssistantStream: vi.fn(),
    addressOptions: () => ({}),
    isVisible: () => true,
    onFallback,
    onStop,
  })
  return { running, refresh, onFallback, onStop, sessionId, follow }
}

beforeEach(() => {
  vi.useFakeTimers()
  handlers = null
  stop.mockReset()
  mocks.followGatewaySession.mockReset()
  mocks.followGatewaySession.mockImplementation((_id: string, next: FakeHandlers) => {
    handlers = next
    return { stop }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useSessionFollow 页面级看门狗', () => {
  it('运行中长时间无事件会主动刷新，连续两次无结果后重连并恢复轮询', async () => {
    const { follow, refresh, onFallback } = create()
    follow.startFollowing()
    // 首个快照到达后进入实时流，页面会在此时补一次刷新。
    handlers?.onSnapshot({ cursor: 1, hasMore: false, items: [] })
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(FOLLOW_IDLE_PROBE_MS)
    expect(refresh).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(FOLLOW_STALL_RECHECK_MS)
    expect(refresh).toHaveBeenCalledTimes(3)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(onFallback).toHaveBeenCalledWith(true)

    // 退避 1 秒后重连 SSE。
    await vi.advanceTimersByTimeAsync(1_000)
    expect(mocks.followGatewaySession).toHaveBeenCalledTimes(2)
    follow.stopFollowing()
  })

  it('主动刷新拿到新数据但流仍不推事件时立即重连', async () => {
    const { follow, refresh } = create({ refresh: async () => true })
    follow.startFollowing()
    handlers?.onSnapshot({ cursor: 1, hasMore: false, items: [] })
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(FOLLOW_IDLE_PROBE_MS)
    expect(refresh).toHaveBeenCalledTimes(2)
    // 不再等第二次探测，直接重连。
    expect(stop).toHaveBeenCalledTimes(1)
    follow.stopFollowing()
  })

  it('探测期间流恢复了事件就不重连', async () => {
    const deferred: { resolve?: (value: boolean) => void } = {}
    const refresh = vi.fn(
      () => new Promise<boolean>((resolve) => { deferred.resolve = resolve }),
    )
    const { follow } = create({ refresh })
    follow.startFollowing()
    handlers?.onSnapshot({ cursor: 1, hasMore: false, items: [] })
    await vi.advanceTimersByTimeAsync(0)
    expect(refresh).toHaveBeenCalledTimes(1)
    // 第一次刷新挂在半空，模拟探测进行中。
    deferred.resolve?.(false)
    await vi.advanceTimersByTimeAsync(FOLLOW_IDLE_PROBE_MS)
    expect(refresh).toHaveBeenCalledTimes(2)
    // 探测期间收到事件，连接是活的。
    handlers?.onEvent({ kind: 'assistant', text: '继续输出', seq: 2 })
    deferred.resolve?.(false)
    await vi.advanceTimersByTimeAsync(FOLLOW_IDLE_PROBE_MS + 1_000)
    expect(stop).not.toHaveBeenCalled()
    follow.stopFollowing()
  })

  it('会话空闲时不启动看门狗', async () => {
    const { follow, refresh } = create({ running: false })
    follow.startFollowing()
    handlers?.onSnapshot({ cursor: 1, hasMore: false, items: [] })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(FOLLOW_IDLE_PROBE_MS * 2)
    expect(refresh).toHaveBeenCalledTimes(1)
    follow.stopFollowing()
  })
})
