import { request } from '@/api/http'

export type RemoteTaskState =
  | 'pending'
  | 'queued'
  | 'running'
  | 'waiting_input'
  | 'waiting_approval'
  | 'paused'
  | 'failed'
  | 'completed'
  | 'cancelled'

export interface RemoteTaskEvent {
  seq: number
  workbenchId: string
  eventId: string
  taskId: string
  sessionId: string
  project: string
  type: string
  state: RemoteTaskState
  title: string
  summary: string
  data: Record<string, unknown> | null
  createdAt: string
}

export interface RemoteTask {
  workbenchId: string
  taskId: string
  sessionId: string
  project: string
  title: string
  state: RemoteTaskState
  summary: string
  evidence: Record<string, unknown> | null
  updatedAt: string
}

export interface TaskFeed {
  ok: boolean
  events: RemoteTaskEvent[]
  tasks: RemoteTask[]
  cursor: number
  hasMore: boolean
}

/** 账号级任务事件流：按游标补齐，返回当前任务快照（跨工作台）。 */
export function fetchTaskFeed(options: {
  cursor?: number
  limit?: number
  workbenchId?: string
} = {}): Promise<TaskFeed> {
  const query = [`limit=${options.limit ?? 50}`]
  if (typeof options.cursor === 'number' && options.cursor > 0) query.push(`cursor=${options.cursor}`)
  if (options.workbenchId) query.push(`workbenchId=${encodeURIComponent(options.workbenchId)}`)
  return request({ path: `/cp/v1/tasks?${query.join('&')}` })
}
