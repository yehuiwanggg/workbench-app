import { request } from './http'

export type TeamRole = 'owner' | 'admin' | 'member'

export interface TeamMember {
  userId: string
  username: string
  displayName: string
  role: TeamRole | string
  createdAt: string
}

export interface TeamInfo {
  org: { id: string; name: string; type: string; ownerId: string }
  myRole: string
  members: TeamMember[]
}

export function fetchTeam(orgId: string): Promise<TeamInfo> {
  return request({ path: `/cp/v1/orgs/${encodeURIComponent(orgId)}/members` })
}

export function addTeamMember(
  orgId: string,
  input: { username: string; role: 'admin' | 'member' },
): Promise<{ member: TeamMember }> {
  return request({
    path: `/cp/v1/orgs/${encodeURIComponent(orgId)}/members`,
    method: 'POST',
    body: input,
  })
}

export function updateTeamMemberRole(
  orgId: string,
  userId: string,
  role: 'admin' | 'member',
): Promise<{ member: TeamMember }> {
  return request({
    path: `/cp/v1/orgs/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
    method: 'PATCH',
    body: { role },
  })
}

export function removeTeamMember(orgId: string, userId: string): Promise<null> {
  return request({
    path: `/cp/v1/orgs/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
    method: 'DELETE',
  })
}

export interface TeamAuditEntry {
  id: string
  actorId: string | null
  actorUsername: string
  actorDisplayName: string
  action: string
  targetType: string | null
  targetId: string | null
  meta: unknown
  createdAt: string
}

export async function fetchTeamAudit(orgId: string, limit = 50): Promise<TeamAuditEntry[]> {
  const result = await request<{ entries: TeamAuditEntry[] }>({
    path: `/cp/v1/orgs/${encodeURIComponent(orgId)}/audit?limit=${limit}`,
  })
  return Array.isArray(result.entries) ? result.entries : []
}
