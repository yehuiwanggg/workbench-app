import type { RemoteTask, RemoteTaskEvent, RemoteTaskState } from '@/api/tasks'

export const TASK_STATE_LABELS: Record<RemoteTaskState, string> = {
  pending: '等待执行',
  queued: '排队中',
  running: '执行中',
  waiting_input: '等待回答',
  waiting_approval: '等待授权',
  paused: '已暂停',
  failed: '执行失败',
  completed: '已完成',
  cancelled: '已取消',
}

export function taskStateLabel(state: RemoteTaskState | string): string {
  return TASK_STATE_LABELS[state as RemoteTaskState] ?? state
}

export function isWaitingState(state: RemoteTaskState): boolean {
  return state === 'waiting_input' || state === 'waiting_approval'
}

export function isActiveState(state: RemoteTaskState): boolean {
  return state === 'pending' || state === 'queued' || state === 'running'
}

export function isFinishedState(state: RemoteTaskState): boolean {
  return state === 'completed' || state === 'failed' || state === 'cancelled' || state === 'paused'
}

export function taskKey(task: Pick<RemoteTask, 'workbenchId' | 'taskId'>): string {
  return `${task.workbenchId}:${task.taskId}`
}

/**
 * 应用一批事件到任务快照：
 * - 事件按 seq 去重，已处理的游标之后的事件才生效；
 * - 同一任务的事件只保留最新 seq 的状态，避免乱序批次把状态回退；
 * - 新任务追加进列表，最后按更新时间倒序。
 */
export function applyTaskEvents(
  tasks: RemoteTask[],
  events: RemoteTaskEvent[],
  cursor: number,
): { tasks: RemoteTask[]; cursor: number; changed: RemoteTask[] } {
  const byKey = new Map(tasks.map((task) => [taskKey(task), task]))
  const lastSeq = new Map<string, number>()
  let nextCursor = cursor
  const changedKeys = new Set<string>()
  for (const event of events) {
    if (!Number.isFinite(event.seq) || event.seq <= cursor) continue
    nextCursor = Math.max(nextCursor, event.seq)
    const key = `${event.workbenchId}:${event.taskId}`
    const previousSeq = lastSeq.get(key) ?? -1
    if (event.seq <= previousSeq) continue
    lastSeq.set(key, event.seq)
    byKey.set(key, {
      workbenchId: event.workbenchId,
      taskId: event.taskId,
      sessionId: event.sessionId,
      project: event.project,
      title: event.title,
      state: event.state,
      summary: event.summary,
      evidence: event.data,
      updatedAt: event.createdAt,
    })
    changedKeys.add(key)
  }
  const nextTasks = Array.from(byKey.values()).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  )
  return {
    tasks: nextTasks,
    cursor: nextCursor,
    changed: nextTasks.filter((task) => changedKeys.has(taskKey(task))),
  }
}

/** 比较两次任务快照，找出需要提醒的新状态（完成/失败/等待回答/等待授权）。 */
export function collectTaskTransitions(
  previous: RemoteTask[],
  next: RemoteTask[],
): Array<{ task: RemoteTask; from: RemoteTaskState | null }> {
  const before = new Map(previous.map((task) => [taskKey(task), task]))
  const result: Array<{ task: RemoteTask; from: RemoteTaskState | null }> = []
  for (const task of next) {
    const old = before.get(taskKey(task))
    if (old && old.state === task.state && old.updatedAt === task.updatedAt) continue
    result.push({ task, from: old?.state ?? null })
  }
  return result
}
