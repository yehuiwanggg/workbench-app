import type { QueuedTaskStatus } from '@/api/queued-tasks'

export const QUEUED_TASK_STATUS_LABELS: Record<QueuedTaskStatus, string> = {
  queued: '排队中',
  claimed: '执行中',
  done: '已完成',
  failed: '执行失败',
  cancelled: '已取消',
  expired: '已过期',
}

export function queuedTaskStatusLabel(status: string): string {
  return QUEUED_TASK_STATUS_LABELS[status as QueuedTaskStatus] ?? status
}

/** 只有还在排队、还没被电脑领取的任务可以取消。 */
export function canCancelQueuedTask(status: string): boolean {
  return status === 'queued'
}

export function queuedTaskTitle(task: { title?: string; prompt: string }): string {
  const title = (task.title ?? '').trim()
  if (title !== '') return title
  const prompt = task.prompt.trim().replace(/\s+/g, ' ')
  return prompt.length > 24 ? `${prompt.slice(0, 24)}…` : prompt
}
