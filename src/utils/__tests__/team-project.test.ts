import { describe, expect, it } from 'vitest'
import { canEditProject, canManageProject, projectRoleLabel } from '@/utils/team-project'

describe('team-project helpers', () => {
  it('角色标签', () => {
    expect(projectRoleLabel('owner')).toBe('所有者')
    expect(projectRoleLabel('viewer')).toBe('只读')
    expect(projectRoleLabel('custom')).toBe('custom')
  })

  it('组织所有者/管理员可管理，分享用户不能管理', () => {
    expect(canManageProject('owner', 'org')).toBe(true)
    expect(canManageProject('admin', 'org')).toBe(true)
    expect(canManageProject('member', 'org')).toBe(false)
    expect(canManageProject('editor', 'share')).toBe(false)
    expect(canManageProject('owner', 'share')).toBe(false)
  })

  it('组织成员与 editor 可编辑，viewer 只读', () => {
    expect(canEditProject('member', 'org')).toBe(true)
    expect(canEditProject('editor', 'share')).toBe(true)
    expect(canEditProject('viewer', 'share')).toBe(false)
  })
})
