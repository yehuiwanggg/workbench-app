import { describe, expect, it } from 'vitest'
import { auditActionLabel, auditActorName } from '@/utils/team-audit'

describe('team-audit helpers', () => {
  it('常见团队动作映射为中文', () => {
    expect(auditActionLabel('org.member_add')).toBe('添加成员')
    expect(auditActionLabel('project.share')).toBe('分享项目')
    expect(auditActionLabel('work_item.reject')).toBe('退回修改')
    expect(auditActionLabel('queued_task.done')).toBe('离线任务完成')
  })

  it('未知动作原样返回，操作人优先显示名称', () => {
    expect(auditActionLabel('custom.action')).toBe('custom.action')
    expect(auditActorName({ actorDisplayName: '张三', actorUsername: 'zhang' })).toBe('张三')
    expect(auditActorName({ actorDisplayName: '', actorUsername: 'zhang' })).toBe('zhang')
    expect(auditActorName({ actorDisplayName: '', actorUsername: '' })).toBe('系统')
  })
})
