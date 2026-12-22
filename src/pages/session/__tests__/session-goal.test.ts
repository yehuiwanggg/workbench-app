import { ref } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getGatewayGoal } from '@/api/gateway'
import { useSessionQueue } from '../useSessionQueue'

vi.mock('@/api/gateway', () => ({
  getGatewayGoal: vi.fn(),
  getGatewaySessionState: vi.fn(async () => ({ queue: [] })),
  listGatewayTodos: vi.fn(async () => []),
}))

vi.mock('@/services/workbench-connection', () => ({ errorText: vi.fn() }))

const readGoal = vi.mocked(getGatewayGoal)
const goal = { objective: '校对设计稿', roundsStarted: 1 }

function createQueue() {
  return useSessionQueue({
    sessionId: ref('session-1'),
    running: ref(false),
    sending: ref(false),
    toast: vi.fn(),
    refreshSubagents: vi.fn(async () => {}),
    scrollToBottom: vi.fn(),
  })
}

beforeEach(() => {
  readGoal.mockReset()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('重新打开会话时过滤已完成的目标', async () => {
  readGoal.mockResolvedValue({ ...goal, phase: 'complete' })
  const session = createQueue()
  await session.refreshGoal()
  expect(session.goal.value).toBeNull()
})

it('目标完成后收起卡片，空闲会话停止轮询', async () => {
  readGoal.mockResolvedValueOnce({ ...goal, phase: 'active' })
  readGoal.mockResolvedValue({ ...goal, phase: 'complete' })
  const session = createQueue()
  session.startTodoPolling()
  await vi.advanceTimersByTimeAsync(0)
  expect(session.goal.value?.phase).toBe('active')
  await vi.advanceTimersByTimeAsync(10_000)
  expect(session.goal.value).toBeNull()
  expect(readGoal).toHaveBeenCalledTimes(2)
})

it.each(['paused', 'blocked'])('保留 %s 状态的目标', async (phase) => {
  readGoal.mockResolvedValue({ ...goal, phase })
  const session = createQueue()
  await session.refreshGoal()
  expect(session.goal.value?.phase).toBe(phase)
})
