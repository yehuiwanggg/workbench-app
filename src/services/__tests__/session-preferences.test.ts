import { describe, expect, it } from 'vitest'
import type { GatewaySession } from '@/api/gateway'
import {
  isSessionUnread,
  markSessionRead,
  normalizeSessionPrefs,
  toggleId,
  withReadBaseline,
} from '@/services/session-preferences'

function session(patch: Partial<GatewaySession>): GatewaySession {
  return {
    id: 's1',
    title: '会话',
    cwd: 'D:/project/a',
    running: false,
    blank: false,
    updatedAt: 1000,
    model: null,
    ...patch,
  }
}

describe('session-preferences', () => {
  it('坏数据按字段兜底', () => {
    expect(normalizeSessionPrefs(null)).toEqual({ pinned: [], favorites: [], lastRead: {} })
    expect(normalizeSessionPrefs({
      pinned: ['a', 1, ''],
      favorites: 'bad',
      lastRead: { a: 10, b: 'x', c: Number.NaN },
    })).toEqual({ pinned: ['a'], favorites: [], lastRead: { a: 10 } })
  })

  it('toggleId 添加或移除', () => {
    expect(toggleId([], 'a')).toEqual(['a'])
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('第一次看到会话时建立已读基线，之后只有更新的回复才算未读', () => {
    const prefs = withReadBaseline({ pinned: [], favorites: [], lastRead: {} }, [
      session({ id: 'a', updatedAt: 5000 }),
    ])
    expect(prefs.lastRead.a).toBe(5000)
    expect(isSessionUnread(session({ id: 'a', updatedAt: 5000 }), prefs.lastRead)).toBe(false)
    expect(isSessionUnread(session({ id: 'a', lastReplyAt: 6000 }), prefs.lastRead)).toBe(true)
  })

  it('打开会话只把已读时间往前推，不会被更旧的时间覆盖', () => {
    const prefs = { pinned: [], favorites: [], lastRead: { a: 6000 } }
    expect(markSessionRead(prefs, session({ id: 'a', lastReplyAt: 5000 }))).toBe(prefs)
    const next = markSessionRead(prefs, session({ id: 'a', lastReplyAt: 8000 }))
    expect(next.lastRead.a).toBe(8000)
    expect(prefs.lastRead.a).toBe(6000)
  })

  it('没有时间戳的会话不产生未读', () => {
    expect(isSessionUnread(session({ id: 'a', updatedAt: 0 }), {})).toBe(false)
  })
})
