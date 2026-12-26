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
