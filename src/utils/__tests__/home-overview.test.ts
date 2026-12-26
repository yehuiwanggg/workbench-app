import { describe, expect, it } from 'vitest'
import type { GatewayAttention, GatewaySession } from '@/api/gateway'
import { buildHomeOverview } from '@/utils/home-overview'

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

function attention(patch: Partial<GatewayAttention>): GatewayAttention {
  return {
    id: 'a1',
    kind: 'question',
    sessionId: 's1',
    title: '需要回答',
    detail: '选哪个',
    questions: [{ id: 'q1', question: '选哪个', options: [], multiSelect: false }],
    owner: 'phone',
    status: 'pending',
    outcome: null,
    createdAt: 100,
    expiresAt: null,
    remainingMs: 0,
    ...patch,
  }
}

describe('home-overview', () => {
  const sessions = [
    session({ id: 'run', title: '跑测试', running: true, updatedAt: 3000 }),
    session({ id: 'new', title: '最新完成', lastReplyAt: 5000 }),
    session({ id: 'old', title: '较早完成', lastReplyAt: 2000 }),
    session({ id: 's1', title: '待回答的会话', lastReplyAt: 1000 }),
  ]

  it('待处理只保留 pending 项，按创建时间排序并补会话标题', () => {
    const overview = buildHomeOverview(sessions, [
      attention({ id: 'late', sessionId: 's1', createdAt: 200 }),
      attention({ id: 'done', sessionId: 's1', status: 'answered', createdAt: 50 }),
      attention({ id: 'early', kind: 'approval', sessionId: 'missing', createdAt: 100 }),
    ])
    expect(overview.pending.map((item) => item.id)).toEqual(['early', 'late'])
    expect(overview.pending[0]?.sessionTitle).toMatch(/会话/)
    expect(overview.pending[1]?.sessionTitle).toBe('待回答的会话')
  })

  it('执行中与最近完成分开，最近完成按时间倒序并限量', () => {
    const overview = buildHomeOverview(sessions, [], 2)
    expect(overview.running.map((item) => item.id)).toEqual(['run'])
    expect(overview.recent.map((item) => item.id)).toEqual(['new', 'old'])
  })

  it('没有会话时返回空列表', () => {
    expect(buildHomeOverview([], [])).toEqual({ pending: [], running: [], recent: [] })
  })
})
