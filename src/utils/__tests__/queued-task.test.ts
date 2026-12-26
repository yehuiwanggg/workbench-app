import { describe, expect, it } from 'vitest'
import { canCancelQueuedTask, queuedTaskStatusLabel, queuedTaskTitle } from '@/utils/queued-task'

describe('queued-task helpers', () => {
  it('状态中文标签', () => {
    expect(queuedTaskStatusLabel('queued')).toBe('排队中')
    expect(queuedTaskStatusLabel('claimed')).toBe('执行中')
    expect(queuedTaskStatusLabel('done')).toBe('已完成')
    expect(queuedTaskStatusLabel('failed')).toBe('执行失败')
    expect(queuedTaskStatusLabel('cancelled')).toBe('已取消')
    expect(queuedTaskStatusLabel('expired')).toBe('已过期')
    expect(queuedTaskStatusLabel('other')).toBe('other')
  })

  it('只有排队中的任务可以取消', () => {
    expect(canCancelQueuedTask('queued')).toBe(true)
    expect(canCancelQueuedTask('claimed')).toBe(false)
    expect(canCancelQueuedTask('done')).toBe(false)
    expect(canCancelQueuedTask('expired')).toBe(false)
  })

  it('标题缺省时取提示词前 24 字', () => {
    expect(queuedTaskTitle({ title: '日报', prompt: '写日报' })).toBe('日报')
    expect(queuedTaskTitle({ title: '', prompt: '  检查今天所有服务的日志\n并总结异常  ' })).toBe('检查今天所有服务的日志 并总结异常')
    const long = queuedTaskTitle({ title: '', prompt: '一'.repeat(40) })
    expect(long).toHaveLength(25)
    expect(long.endsWith('…')).toBe(true)
  })
})
