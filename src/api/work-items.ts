import { request } from './http'

export type WorkItemStatus = 'todo' | 'doing' | 'review' | 'done'

export interface WorkItem {
  id: string
  projectId: string
  title: string
  description: string
  status: WorkItemStatus
  assigneeUserId: string | null
  assigneeUsername: string
  assigneeDisplayName: string
  createdBy: string
  createdAt: string
  updatedAt: string
  submittedAt: string | null
  reviewedAt: string | null
  reviewNote: string
}

export interface MyWorkItem extends WorkItem {
  projectName: string
  orgName: string
}

export async function listMyWorkItems(): Promise<MyWorkItem[]> {
  const result = await request<{ items: MyWorkItem[] }>({ path: '/cp/v1/work-items/mine' })
  return Array.isArray(result.items) ? result.items : []
}

export async function listWorkItems(projectId: string): Promise<WorkItem[]> {
  const result = await request<{ items: WorkItem[] }>({
    path: `/cp/v1/projects/${encodeURIComponent(projectId)}/work-items`,
  })
  return Array.isArray(result.items) ? result.items : []
}

export function createWorkItem(
  projectId: string,
  input: { title: string; description?: string; assigneeUserId?: string | null },
): Promise<{ item: WorkItem }> {
  return request({
    path: `/cp/v1/projects/${encodeURIComponent(projectId)}/work-items`,
    method: 'POST',
    body: input,
  })
}

export function updateWorkItem(
  id: string,
  input: { title?: string; description?: string; assigneeUserId?: string | null; status?: 'todo' | 'doing' },
): Promise<{ item: WorkItem }> {
  return request({ path: `/cp/v1/work-items/${encodeURIComponent(id)}`, method: 'PATCH', body: input })
}

export function submitWorkItem(id: string): Promise<{ item: WorkItem }> {
  return request({ path: `/cp/v1/work-items/${encodeURIComponent(id)}/submit`, method: 'POST' })
}

export function reviewWorkItem(
  id: string,
  decision: 'accept' | 'reject',
  note = '',
): Promise<{ item: WorkItem }> {
  return request({
    path: `/cp/v1/work-items/${encodeURIComponent(id)}/review`,
    method: 'POST',
    body: { decision, ...(note !== '' ? { note } : {}) },
  })
}

export function archiveWorkItem(id: string): Promise<null> {
  return request({ path: `/cp/v1/work-items/${encodeURIComponent(id)}`, method: 'DELETE' })
}

export interface WorkItemComment {
  id: string
  workItemId: string
  authorId: string
  authorUsername: string
  authorDisplayName: string
  body: string
  createdAt: string
}

export async function listWorkItemComments(id: string): Promise<WorkItemComment[]> {
  const result = await request<{ comments: WorkItemComment[] }>({
    path: `/cp/v1/work-items/${encodeURIComponent(id)}/comments`,
  })
  return Array.isArray(result.comments) ? result.comments : []
}

export function addWorkItemComment(id: string, body: string): Promise<{ comment: WorkItemComment }> {
  return request({
    path: `/cp/v1/work-items/${encodeURIComponent(id)}/comments`,
    method: 'POST',
    body: { body },
  })
}

export function deleteWorkItemComment(id: string, commentId: string): Promise<null> {
  return request({
    path: `/cp/v1/work-items/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
    method: 'DELETE',
  })
}
