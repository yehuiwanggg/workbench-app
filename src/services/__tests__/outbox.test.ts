import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearOutbox,
  enqueueOutbox,
  loadOutbox,
  normalizeOutbox,
  removeOutboxItem,
} from '@/services/outbox'

const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
  })
})

describe('outbox', () => {
  it('校验坏数据并截断超长文本', () => {
    expect(normalizeOutbox(null)).toEqual([])
    const items = normalizeOutbox([
      { id: 'a', sessionId: 's1', text: '  继续  ', createdAt: 1 },
      { id: 'a', sessionId: 's1', text: '重复', createdAt: 2 },
      { id: 'b', sessionId: '', text: '没有会话' },
      { id: 'c', sessionId: 's1', text: 'x'.repeat(9000), createdAt: 3 },
    ])
    expect(items.map((item) => item.id)).toEqual(['a', 'c'])
    expect(items[1]?.text.length).toBe(8000)
  })

  it('入队、删除、清空都落盘', () => {
    const first = enqueueOutbox('s1', '第一条', 100)
    expect(first).toHaveLength(1)
    const second = enqueueOutbox('s2', '第二条', 200)
    expect(second).toHaveLength(2)
    expect(loadOutbox().map((item) => item.sessionId)).toEqual(['s1', 's2'])
    expect(removeOutboxItem(second[0]!.id)).toHaveLength(1)
    expect(clearOutbox()).toEqual([])
    expect(loadOutbox()).toEqual([])
  })

  it('空会话或空文本不入队', () => {
    expect(enqueueOutbox('', '你好')).toEqual([])
    expect(enqueueOutbox('s1', '   ')).toEqual([])
  })

  it('超过 20 条时保留最新消息', () => {
    for (let index = 1; index <= 21; index += 1) enqueueOutbox('s1', `第${index}条`, index)
    const items = loadOutbox()
    expect(items).toHaveLength(20)
    expect(items[0]?.text).toBe('第2条')
    expect(items[19]?.text).toBe('第21条')
  })
})
