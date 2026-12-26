export const PROJECT_ROLE_LABELS: Record<string, string> = {
  owner: '所有者',
  admin: '管理员',
  member: '成员',
  editor: '可编辑',
  viewer: '只读',
}

export function projectRoleLabel(role: string): string {
  return PROJECT_ROLE_LABELS[role] ?? role
}

/** 只有组织所有者/管理员能归档和分享项目；通过分享获得权限的用户不能管理。 */
export function canManageProject(role: string, source: 'org' | 'share'): boolean {
  return source === 'org' && (role === 'owner' || role === 'admin')
}

/** 组织成员和 editor 分享可以修改项目信息；viewer 只读。 */
export function canEditProject(role: string, source: 'org' | 'share'): boolean {
  if (source === 'org') return role === 'owner' || role === 'admin' || role === 'member'
  return role === 'editor'
}

/** 编辑项目时只提交填写的字段；清空 Git 地址按 null 提交，默认分支留空则保持原值。 */
export function buildProjectEditPayload(input: {
  name: string
  gitUrl: string
  defaultBranch: string
}): { name?: string; gitUrl?: string | null; defaultBranch?: string } {
  const payload: { name?: string; gitUrl?: string | null; defaultBranch?: string } = {}
  const name = input.name.trim()
  if (name !== '') payload.name = name
  payload.gitUrl = input.gitUrl.trim() === '' ? null : input.gitUrl.trim()
  const branch = input.defaultBranch.trim()
  if (branch !== '') payload.defaultBranch = branch
  return payload
}
