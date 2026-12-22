import { ref } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('@/api/gateway', () => {
  class GatewayError extends Error {
    readonly code: string
    readonly statusCode: number
    readonly retryable = false
    constructor(statusCode: number, body: { code?: string; message?: string }) {
      super(body.message || '网关错误')
      this.name = 'GatewayError'
      this.code = body.code || 'gateway_error'
      this.statusCode = statusCode
    }
  }
  return {
    GatewayError,
    getGatewayGoal: vi.fn(async () => null),
    getGatewaySessionState: vi.fn(async () => ({ queue: [] })),
    listGatewayTodos: vi.fn(async () => []),
    updateGatewayQueueItem: vi.fn(async () => ({ ok: true, accepted: true, action: 'steer' })),
  }
})

vi.mock('@/services/workbench-connection', () => ({
  errorText: (_cause: unknown, fallback: string) => fallback,
}))

import { GatewayError, getGatewaySessionState, updateGatewayQueueItem } from '@/api/gateway'
import { useSessionQueue } from '../useSessionQueue'

const readState = vi.mocked(getGatewaySessionState)
const updateQueue = vi.mocked(updateGatewayQueueItem)

function queueState(rows: Array<{ id: string; placement: string; text: string }>) {
  return {
    queue: rows.map((row) => ({
      id: row.id,
      placement: row.placement,
      content: [{ type: 'text', text: row.text }],
    })),
  } as never
}

function createQueue() {
  const onSteered = vi.fn()
  const toast = vi.fn()
  const scrollToBottom = vi.fn()
  const session = useSessionQueue({
    sessionId: ref('session-1'),
    running: ref(true),
    sending: ref(false),
    toast,
    refreshSubagents: vi.fn(async () => {}),
    scrollToBottom,
    onSteered,
  })
  return { session, onSteered, toast, scrollToBottom }
}

beforeEach(() => {
  readState.mockReset()
  updateQueue.mockReset()
})

it('只展示真正的排队消息，收起已插队和上下文注入', async () => {
  readState.mockResolvedValue(queueState([
    { id: 'q1', placement: 'queued', text: '排队一' },
    { id: 's1', placement: 'steering', text: '已插队' },
    { id: 'c1', placement: 'context', text: '注入上下文' },
    { id: 'q1', placement: 'queued', text: '排队一（重复）' },
  ]))
  const { session } = createQueue()
  await session.refreshQueue()
  expect(session.queue.value.map((row) => row.id)).toEqual(['q1'])
})

it('插队后立即从列表移除，服务端仍返回 steering 时也不会再挂出来', async () => {
  readState.mockResolvedValueOnce(queueState([{ id: 'q1', placement: 'queued', text: '排队一' }]))
  const { session, onSteered, toast } = createQueue()
  await session.refreshQueue()
  expect(session.queue.value).toHaveLength(1)

  // 服务端快照落后一拍：插队后仍然带着同一条，只是状态变成 steering。
  readState.mockResolvedValue(queueState([{ id: 'q1', placement: 'steering', text: '排队一' }]))
  await session.steerQueueItem(session.queue.value[0]!)
  expect(updateQueue).toHaveBeenCalledWith('session-1', 'q1', { action: 'steer' })
  expect(onSteered).toHaveBeenCalledTimes(1)
  expect(toast).toHaveBeenCalledWith('已插队')
  expect(session.queue.value).toEqual([])
})

it('当前轮不再接受插队时给出准确提示并刷新列表', async () => {
  readState.mockResolvedValue(queueState([{ id: 'q1', placement: 'queued', text: '排队一' }]))
  updateQueue.mockRejectedValue(new GatewayError(409, {
    code: 'session/steer-unavailable',
    message: 'current turn no longer accepts steering',
  }))
  const { session, onSteered, toast } = createQueue()
  await session.refreshQueue()
  await session.steerQueueItem(session.queue.value[0]!)
  expect(toast).toHaveBeenCalledWith('当前轮已不接受插队，消息会按顺序执行')
  expect(onSteered).not.toHaveBeenCalled()
  // 失败后重新读了队列，列表与桌面端状态保持一致。
  expect(readState).toHaveBeenCalledTimes(2)
})

it('删除排队消息后列表同步移除', async () => {
  readState.mockResolvedValueOnce(queueState([{ id: 'q1', placement: 'queued', text: '排队一' }]))
  readState.mockResolvedValueOnce(queueState([]))
  const { session } = createQueue()
  await session.refreshQueue()
  await session.removeQueueItem(session.queue.value[0]!)
  expect(updateQueue).toHaveBeenCalledWith('session-1', 'q1', { action: 'remove' })
  expect(session.queue.value).toEqual([])
})
