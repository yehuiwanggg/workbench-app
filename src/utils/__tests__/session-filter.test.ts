import { describe, expect, it } from 'vitest'
import type { GatewaySession } from '@/api/gateway'
import { countByFilter, filterSessions, sortSessions } from '@/utils/session-filter'

function session(patch: Partial<GatewaySession>): GatewaySession {
  return {
    id: 's1',
    title: '会话',
    cwd: 'D:/project/alpha',
    running: false,
    blank: false,
    updatedAt: 1000,
    model: null,
    ...patch,
  }
}

const base = {
  query: '',
  project: '',
  filter: 'all' as const,
  pinned: [] as string[],
  favorites: [] as string[],
  lastRead: {} as Record<string, number>,
}

const sessions = [
  session({ id: 'a', title: '修复登录', cwd: 'D:/project/alpha', lastReplyAt: 3000 }),
  session({ id: 'b', title: '生成周报', cwd: 'D:/project/beta', running: true, updatedAt: 2000 }),
  session({ id: 'c', title: '设计稿评审', cwd: 'D:/project/alpha', lastReplyAt: 5000 }),
]

describe('session-filter', () => {
  it('关键词匹配标题、项目名和路径', () => {
    expect(filterSessions(sessions, { ...base, query: '登录' }).map((item) => item.id)).toEqual(['a'])
    expect(filterSessions(sessions, { ...base, query: 'beta' }).map((item) => item.id)).toEqual(['b'])
    expect(filterSessions(sessions, { ...base, query: 'ALPHA' }).map((item) => item.id)).toEqual(['c', 'a'])
  })

  it('按项目、运行中、收藏筛选', () => {
    expect(filterSessions(sessions, { ...base, project: 'D:/project/alpha' }).map((item) => item.id)).toEqual(['c', 'a'])
    expect(filterSessions(sessions, { ...base, filter: 'running' }).map((item) => item.id)).toEqual(['b'])
    expect(filterSessions(sessions, { ...base, filter: 'favorite', favorites: ['c'] }).map((item) => item.id)).toEqual(['c'])
  })

  it('未读按最后回复时间与已读基线比较', () => {
    const result = filterSessions(sessions, {
      ...base,
      filter: 'unread',
      lastRead: { a: 3000, b: 2000, c: 4000 },
    })
    expect(result.map((item) => item.id)).toEqual(['c'])
  })

  it('置顶优先，其余运行中/最近回复在前', () => {
    expect(sortSessions(sessions, ['a']).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(sortSessions(sessions).map((item) => item.id)).toEqual(['b', 'c', 'a'])
  })

  it('计数按当前项目范围统计', () => {
    expect(countByFilter(sessions, ['a'], { c: 4000 }, '')).toEqual({
      all: 3,
      running: 1,
      unread: 3,
      favorite: 1,
    })
    expect(countByFilter(sessions, ['a'], { c: 4000 }, 'D:/project/alpha')).toEqual({
      all: 2,
      running: 0,
      unread: 2,
      favorite: 1,
    })
  })
})
