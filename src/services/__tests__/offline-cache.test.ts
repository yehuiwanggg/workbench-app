import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadSessionListCache,
  loadTimelineCache,
  normalizeCachedSessions,
  normalizeCachedTimeline,
  saveSessionListCache,
  saveTimelineCache,
} from '@/services/offline-cache'
import type { GatewaySession, GatewayTimelineItem } from '@/api/gateway'

const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
  })
})

function session(patch: Partial<GatewaySession>): GatewaySession {
  return {
    id: 's1', title: '会话', cwd: 'D:/a', running: true, blank: false, updatedAt: 1000, model: null, ...patch,
  }
}

describe('offline-cache', () => {
  it('会话缓存只保留离线查看字段，运行中不缓存', () => {
    saveSessionListCache('wb1', [session({ id: 's1', running: true }), session({ id: 's2', title: '' })])
    const cached = loadSessionListCache('wb1')
    expect(cached?.items).toHaveLength(2)
    expect(cached?.items[0]).toMatchObject({ id: 's1', running: false, blank: false })
    expect(loadSessionListCache('wb2')).toBeNull()
  })

  it('时间线缓存截断长文本并限制条数', () => {
    const items: GatewayTimelineItem[] = Array.from({ length: 50 }, (_, index) => ({
      kind: 'assistant', type: 'assistant/message', text: `${index}:${'x'.repeat(3000)}`, seq: index,
    }))
    saveTimelineCache('wb1', 's1', items)
    const cached = loadTimelineCache('wb1', 's1')
    expect(cached?.items).toHaveLength(40)
    expect(cached?.items[0]?.seq).toBe(10)
    expect(cached?.items[0]?.text.length).toBe(2000)
    expect(loadTimelineCache('wb1', 's2')).toBeNull()
  })

  it('损坏或不合法的缓存返回 null', () => {
    expect(normalizeCachedSessions(null)).toBeNull()
    expect(normalizeCachedSessions({ savedAt: 1, items: [{ id: '' }] })).toBeNull()
    expect(normalizeCachedTimeline({ savedAt: 'x', items: [] })).toBeNull()
    expect(normalizeCachedTimeline({ savedAt: 1, items: [{ type: 'x' }] })).toBeNull()
  })
})
