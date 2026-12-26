import { request } from './http'

export interface TeamProject {
  id: string
  name: string
  gitUrl: string | null
  defaultBranch: string
  ownerOrgId: string
  ownerOrgName: string
  createdBy: string
  createdAt: string
  archivedAt: string | null
  role: string
  source: 'org' | 'share'
}

export interface TeamProjectShare {
  id: string
  userId: string
  username: string
  displayName: string
  role: string
  createdAt: string
}

export interface TeamProjectDetail {
  project: TeamProject
  access: {
    role: string
    source: 'org' | 'share'
    canEdit: boolean
    canManage: boolean
    canShare: boolean
  }
  shares: TeamProjectShare[]
}

export async function listTeamProjects(): Promise<TeamProject[]> {
  const result = await request<{ projects: TeamProject[] }>({ path: '/cp/v1/projects' })
  return Array.isArray(result.projects) ? result.projects : []
}

export function createTeamProject(input: {
  name: string
  gitUrl?: string
  defaultBranch?: string
}): Promise<{ project: TeamProject }> {
  return request({ path: '/cp/v1/projects', method: 'POST', body: input })
}

export function getTeamProject(id: string): Promise<TeamProjectDetail> {
  return request({ path: `/cp/v1/projects/${encodeURIComponent(id)}` })
}

export function updateTeamProject(
  id: string,
  input: { name?: string; gitUrl?: string | null; defaultBranch?: string },
): Promise<{ project: TeamProject }> {
  return request({ path: `/cp/v1/projects/${encodeURIComponent(id)}`, method: 'PATCH', body: input })
}

export function archiveTeamProject(id: string): Promise<null> {
  return request({ path: `/cp/v1/projects/${encodeURIComponent(id)}`, method: 'DELETE' })
}

export function shareTeamProject(
  id: string,
  username: string,
  role: 'viewer' | 'editor',
): Promise<{ share: TeamProjectShare }> {
  return request({
    path: `/cp/v1/projects/${encodeURIComponent(id)}/shares`,
    method: 'POST',
    body: { username, role },
  })
}

export function removeTeamProjectShare(id: string, shareId: string): Promise<null> {
  return request({
    path: `/cp/v1/projects/${encodeURIComponent(id)}/shares/${encodeURIComponent(shareId)}`,
    method: 'DELETE',
  })
}
