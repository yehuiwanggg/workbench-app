import { describe, expect, it } from 'vitest'
import { canAddMembers, canManageMember, teamRoleLabel } from '@/utils/team'

describe('team helpers', () => {
  it('角色中文标签', () => {
    expect(teamRoleLabel('owner')).toBe('所有者')
    expect(teamRoleLabel('admin')).toBe('管理员')
    expect(teamRoleLabel('member')).toBe('成员')
    expect(teamRoleLabel('guest')).toBe('guest')
  })

  it('只有所有者和管理员可以添加成员', () => {
    expect(canAddMembers('owner')).toBe(true)
    expect(canAddMembers('admin')).toBe(true)
    expect(canAddMembers('member')).toBe(false)
  })

  it('所有者可以管理非所有者，管理员不能管理其他管理员', () => {
    const base = { myUserId: 'me', targetUserId: 'other', targetRole: 'member' }
    expect(canManageMember({ ...base, myRole: 'owner' })).toBe(true)
    expect(canManageMember({ ...base, myRole: 'owner', targetRole: 'admin' })).toBe(true)
    expect(canManageMember({ ...base, myRole: 'owner', targetRole: 'owner' })).toBe(false)
    expect(canManageMember({ ...base, myRole: 'admin' })).toBe(true)
    expect(canManageMember({ ...base, myRole: 'admin', targetRole: 'admin' })).toBe(false)
    expect(canManageMember({ ...base, myRole: 'admin', nextRole: 'admin' })).toBe(false)
    expect(canManageMember({ ...base, myRole: 'member' })).toBe(false)
  })

  it('管理员可以退出自己，但不能管理所有者', () => {
    expect(canManageMember({
      myRole: 'admin', myUserId: 'me', targetUserId: 'me', targetRole: 'admin',
    })).toBe(true)
    expect(canManageMember({
      myRole: 'admin', myUserId: 'me', targetUserId: 'owner', targetRole: 'owner',
    })).toBe(false)
  })
})
