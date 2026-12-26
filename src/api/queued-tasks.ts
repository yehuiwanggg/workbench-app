import { request } from './http'

export type QueuedTaskStatus = 'queued' | 'claimed' | 'done' | 'failed' | 'cancelled' | 'expired'

export interface QueuedTask {
  id: string
  workbenchId: string
  sessionId: string
  prompt: string
  title: string
  status: QueuedTaskStatus
  createdAt: string
  expiresAt: string
  claimedAt: string | null
  completedAt: string | null
  error: string
}

export async function listQueuedTasks(workbenchId?: string): Promise<QueuedTask[]> {
  const query = workbenchId ? `?workbenchId=${encodeURIComponent(workbenchId)}` : ''
  const result = await request<{ tasks: QueuedTask[] }>({ path: `/cp/v1/queued-tasks${query}` })
  return Array.isArray(result.tasks) ? result.tasks : []
}

export function createQueuedTask(input: {
  workbenchId: string
  sessionId: string
  prompt: string
  title?: string
  expiresInMinutes?: number
}): Promise<{ task: QueuedTask }> {
  return request({
    path: '/cp/v1/queued-tasks',
    method: 'POST',
    body: input,
  })
}

export function cancelQueuedTask(id: string): Promise<{ task: QueuedTask }> {
  return request({ path: `/cp/v1/queued-tasks/${encodeURIComponent(id)}`, method: 'DELETE' })
}
