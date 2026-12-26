import { describe, expect, it } from 'vitest'
import {
  canReviewWorkItem,
  canSubmitWorkItem,
  canToggleWorkItemStatus,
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
})
