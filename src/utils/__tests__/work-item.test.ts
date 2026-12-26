import { describe, expect, it } from 'vitest'
import {
  activeMyWorkItems,
  buildWorkItemEditPayload,
  canDeleteWorkItemComment,
  canReviewWorkItem,
  canSubmitWorkItem,
  canToggleWorkItemStatus,
  filterWorkItems,
  workItemStatusLabel,
} from '@/utils/work-item'

describe('work-item helpers', () => {
  it('状态中文标签', () => {
    expect(workItemStatusLabel('todo')).toBe('待办')
    expect(workItemStatusLabel('doing')).toBe('进行中')
    expect(workItemStatusLabel('review')).toBe('待评审')
    expect(workItemStatusLabel('done')).toBe('已完成')
    expect(workItemStatusLabel('other')).toBe('other')
  })

  it('提交与评审的可用状态', () => {
    expect(canSubmitWorkItem('todo')).toBe(true)
    expect(canSubmitWorkItem('doing')).toBe(true)
    expect(canSubmitWorkItem('review')).toBe(false)
    expect(canSubmitWorkItem('done')).toBe(false)
    expect(canReviewWorkItem('review')).toBe(true)
    expect(canReviewWorkItem('doing')).toBe(false)
  })

  it('只有待办/进行中可以互相切换状态', () => {
    expect(canToggleWorkItemStatus('todo')).toBe(true)
    expect(canToggleWorkItemStatus('doing')).toBe(true)
    expect(canToggleWorkItemStatus('review')).toBe(false)
    expect(canToggleWorkItemStatus('done')).toBe(false)
  })

  it('评论只能由作者或管理员删除', () => {
    expect(canDeleteWorkItemComment('me', 'me', false)).toBe(true)
    expect(canDeleteWorkItemComment('me', 'other', false)).toBe(false)
    expect(canDeleteWorkItemComment('me', 'other', true)).toBe(true)
    expect(canDeleteWorkItemComment('', '', false)).toBe(false)
  })

  it('首页只展示未完成工作项并截断到 5 条', () => {
    const items = [
      { status: 'done', id: 1 },
      { status: 'todo', id: 2 },
      { status: 'doing', id: 3 },
      { status: 'review', id: 4 },
      { status: 'todo', id: 5 },
      { status: 'todo', id: 6 },
      { status: 'doing', id: 7 },
    ]
    expect(activeMyWorkItems(items).map((item) => item.id)).toEqual([2, 3, 4, 5, 6])
    expect(activeMyWorkItems(items, 2).map((item) => item.id)).toEqual([2, 3])
  })

  it('编辑工作项时按是否有成员列表决定是否提交负责人', () => {
    expect(buildWorkItemEditPayload({
      title: '  新标题 ', description: ' 描述 ', assigneeUserId: 'u1', canAssign: true,
    })).toEqual({ title: '新标题', description: '描述', assigneeUserId: 'u1' })
    const payload = buildWorkItemEditPayload({
      title: '标题', description: '', assigneeUserId: 'u1', canAssign: false,
    })
    expect(payload).toEqual({ title: '标题', description: '' })
    expect('assigneeUserId' in payload).toBe(false)
  })

  it('工作项列表按状态筛选', () => {
    const items = [
      { status: 'todo', id: 1 },
      { status: 'doing', id: 2 },
      { status: 'review', id: 3 },
      { status: 'done', id: 4 },
    ]
    expect(filterWorkItems(items, 'all').map((item) => item.id)).toEqual([1, 2, 3, 4])
    expect(filterWorkItems(items, 'review').map((item) => item.id)).toEqual([3])
    expect(filterWorkItems(items, 'todo').map((item) => item.id)).toEqual([1])
  })
})
