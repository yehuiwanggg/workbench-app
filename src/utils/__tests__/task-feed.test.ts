import { describe, expect, it } from 'vitest'
import type { RemoteTask, RemoteTaskEvent } from '@/api/tasks'
import {
  applyTaskEvents,
  collectTaskTransitions,
  isActiveState,
  isFinishedState,
  isWaitingState,
  taskStateLabel,
} from '@/utils/task-feed'

function event(patch: Partial<RemoteTaskEvent>): RemoteTaskEvent {
  return {
    seq: 1,
    workbenchId: 'wb1',
    eventId: 'e1',
    taskId: 't1',
    sessionId: 's1',
    project: 'D:/a',
    type: 'state',
    state: 'running',
    title: '任务',
    summary: '正在执行',
    data: null,
    createdAt: '2026-12-26T06:00:00.000Z',
    ...patch,
  }
}

function task(patch: Partial<RemoteTask>): RemoteTask {
  return {
    workbenchId: 'wb1',
    taskId: 't1',
    sessionId: 's1',
    project: 'D:/a',
    title: '任务',
    state: 'running',
    summary: '正在执行',
    evidence: null,
    updatedAt: '2026-12-26T06:00:00.000Z',
    ...patch,
  }
}

describe('task-feed', () => {
  it('状态分类与中文标签', () => {
    expect(isWaitingState('waiting_input')).toBe(true)
    expect(isWaitingState('running')).toBe(false)
    expect(isActiveState('queued')).toBe(true)
    expect(isFinishedState('failed')).toBe(true)
    expect(taskStateLabel('waiting_approval')).toBe('等待授权')
    expect(taskStateLabel('unknown')).toBe('unknown')
  })

  it('按 seq 去重并让同一任务只保留最新事件', () => {
    const events = [
      event({ seq: 3, state: 'completed', summary: '已完成', createdAt: '2026-12-26T06:02:00.000Z' }),
      event({ seq: 2, state: 'running', createdAt: '2026-12-26T06:01:00.000Z' }),
      event({ seq: 1, state: 'pending', createdAt: '2026-12-26T06:00:00.000Z' }),
    ]
    const result = applyTaskEvents([], events, 0)
    expect(result.cursor).toBe(3)
    expect(result.tasks).toHaveLength(1)
    expect(result.tasks[0]?.state).toBe('completed')
    expect(result.changed).toHaveLength(1)

    // 游标之后的新事件才生效
    const ignored = applyTaskEvents(result.tasks, [event({ seq: 3, state: 'failed' })], 3)
    expect(ignored.tasks[0]?.state).toBe('completed')
    expect(ignored.cursor).toBe(3)
  })

  it('新任务按更新时间倒序合并进列表', () => {
    const existing = [task({ taskId: 'old', updatedAt: '2026-12-26T05:00:00.000Z' })]
    const result = applyTaskEvents(existing, [
      event({ seq: 5, taskId: 'new', createdAt: '2026-12-26T07:00:00.000Z', workbenchId: 'wb2', state: 'completed' }),
    ], 4)
    expect(result.tasks.map((item) => item.taskId)).toEqual(['new', 'old'])
    expect(result.cursor).toBe(5)
  })

  it('只报告状态或更新时间发生变化的转换', () => {
    const before = [task({ taskId: 'a', state: 'running' }), task({ taskId: 'b', state: 'completed' })]
    const after = [
      task({ taskId: 'a', state: 'completed' }),
      task({ taskId: 'b', state: 'completed' }),
      task({ taskId: 'c', state: 'failed' }),
    ]
    const changes = collectTaskTransitions(before, after)
    expect(changes.map((item) => [item.task.taskId, item.from, item.task.state])).toEqual([
      ['a', 'running', 'completed'],
      ['c', null, 'failed'],
    ])
  })
})
