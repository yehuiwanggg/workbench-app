import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useSessionFollow } from '@/pages/session/useSessionFollow'
import { followGatewaySession } from '@/api/gateway-follow'

vi.mock('@/api/gateway-follow', () => ({ followGatewaySession: vi.fn() }))

afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('首帧后退出轮询，断线恢复轮询和订阅，后台不重连且旧帧失效', () => {
  vi.useFakeTimers()
  const open = vi.mocked(followGatewaySession)
  const stop = vi.fn()
  open.mockReturnValue({ stop })
  const refresh = vi.fn()
  const onAssistantStream = vi.fn()
  let visible = true
  const follow = useSessionFollow({
    sessionId: ref('session'), running: ref(false), isVisible: () => visible,
    isLoaded: () => true, refresh, onSnapshot: vi.fn(), onEvent: vi.fn(), onAssistantStream,
    addressOptions: () => ({}), onStop: vi.fn(), onFallback: vi.fn(),
  })
  follow.startFollowing()
  follow.startFollowing()
  expect(open).toHaveBeenCalledTimes(1)
  const first = open.mock.calls[0]![1]
  vi.advanceTimersByTime(2000)
  expect(refresh).toHaveBeenCalledOnce()
  first.onAssistantStream({ type: 'chunk', chunk: { text: '首段' } })
  expect(refresh).toHaveBeenLastCalledWith(true)
  vi.advanceTimersByTime(4000)
  expect(refresh).toHaveBeenCalledTimes(2)
  first.onError?.(new Error('断线'))
  first.onClose?.()
  vi.advanceTimersByTime(2000)
  expect(refresh).toHaveBeenCalledTimes(3)
  expect(open).toHaveBeenCalledTimes(2)
  first.onAssistantStream({ type: 'chunk' })
  expect(onAssistantStream).toHaveBeenCalledOnce()
  visible = false
  follow.stopFollowing()
  vi.advanceTimersByTime(15000)
  expect(stop).toHaveBeenCalledTimes(2)
  expect(refresh).toHaveBeenCalledTimes(3)
  visible = true
  follow.startFollowing()
  expect(open).toHaveBeenCalledTimes(3)
  follow.stopFollowing()
})
