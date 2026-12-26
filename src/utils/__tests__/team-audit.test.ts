import { describe, expect, it } from 'vitest'
import { auditActionLabel, auditActorName, auditTargetLabel } from '@/utils/team-audit'

describe('team-audit helpers', () => {
  it('常见团队动作映射为中文', () => {
    expect(auditActionLabel('org.member_add')).toBe('添加成员')
    expect(auditActionLabel('project.share')).toBe('分享项目')
    expect(auditActionLabel('work_item.reject')).toBe('退回修改')
    expect(auditActionLabel('queued_task.done')).toBe('离线任务完成')
    expect(auditActionLabel('auth.register')).toBe('注册账号')
    expect(auditActionLabel('workbench.register')).toBe('注册工作台')
  })

  it('未知动作原样返回，操作人优先显示名称', () => {
    expect(auditActionLabel('custom.action')).toBe('custom.action')
    expect(auditActorName({ actorDisplayName: '张三', actorUsername: 'zhang' })).toBe('张三')
    expect(auditActorName({ actorDisplayName: '', actorUsername: 'zhang' })).toBe('zhang')
    expect(auditActorName({ actorDisplayName: '', actorUsername: '' })).toBe('系统')
  })

  it('目标类型显示中文标签', () => {
    expect(auditTargetLabel('project')).toBe('项目')
    expect(auditTargetLabel('work_item')).toBe('工作项')
    expect(auditTargetLabel('user')).toBe('成员')
    expect(auditTargetLabel('other')).toBe('other')
    expect(auditTargetLabel(null)).toBe('')
  })
})
