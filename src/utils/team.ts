export const TEAM_ROLE_LABELS: Record<string, string> = {
  owner: '所有者',
  admin: '管理员',
  member: '成员',
}

export function teamRoleLabel(role: string): string {
  return TEAM_ROLE_LABELS[role] ?? role
}

export function canAddMembers(myRole: string): boolean {
  return myRole === 'owner' || myRole === 'admin'
}

/**
 * 是否能管理某个成员：所有者可管理除自己外的所有非所有者；
 * 管理员只能管理普通成员和自己（退出组织），不能改其他管理员或所有者。
 */
export function canManageMember(input: {
  myRole: string
  myUserId: string
  targetUserId: string
  targetRole: string
  nextRole?: 'admin' | 'member'
}): boolean {
  if (input.targetRole === 'owner') return false
  if (input.myRole === 'owner') return true
  if (input.myRole !== 'admin') return false
  if (input.targetUserId === input.myUserId) return true
  if (input.targetRole === 'admin' || input.nextRole === 'admin') return false
  return true
}
