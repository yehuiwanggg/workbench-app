import type { WorkItemStatus } from '@/api/work-items'

export const WORK_ITEM_STATUS_LABELS: Record<WorkItemStatus, string> = {
  todo: '待办',
  doing: '进行中',
  review: '待评审',
  done: '已完成',
}

export function workItemStatusLabel(status: string): string {
  return WORK_ITEM_STATUS_LABELS[status as WorkItemStatus] ?? status
}

/** 待办/进行中可提交评审；已完成或评审中不能再提交。 */
export function canSubmitWorkItem(status: string): boolean {
  return status === 'todo' || status === 'doing'
}

/** 只有待评审的工作项可以评审。 */
export function canReviewWorkItem(status: string): boolean {
  return status === 'review'
}

/** 进行中/待办可以互相切换；已完成和待评审不允许直接改状态。 */
export function canToggleWorkItemStatus(status: string): boolean {
  return status === 'todo' || status === 'doing'
}

/** 评论作者本人或组织所有者/管理员可以删除评论。 */
export function canDeleteWorkItemComment(myUserId: string, authorId: string, canManage: boolean): boolean {
  return canManage || (myUserId !== '' && authorId === myUserId)
}

/** 首页只展示未完成的工作项，最多 limit 条。 */
export function activeMyWorkItems<T extends { status: string }>(items: T[], limit = 5): T[] {
  return items.filter((item) => item.status !== 'done').slice(0, limit)
}

/** 编辑工作项时只在能选负责人（拿得到组织成员列表）时才提交负责人字段。 */
export function buildWorkItemEditPayload(input: {
  title: string
  description: string
  assigneeUserId: string | null
  canAssign: boolean
}): { title: string; description: string; assigneeUserId?: string | null } {
  const payload: { title: string; description: string; assigneeUserId?: string | null } = {
    title: input.title.trim(),
    description: input.description.trim(),
  }
  if (input.canAssign) payload.assigneeUserId = input.assigneeUserId
  return payload
}

export type WorkItemFilter = 'all' | WorkItemStatus

/** 工作项列表筛选：全部或按状态过滤。 */
export function filterWorkItems<T extends { status: string }>(items: T[], filter: WorkItemFilter): T[] {
  if (filter === 'all') return items
  return items.filter((item) => item.status === filter)
}
