import { describe, expect, it } from 'vitest'
import type { GatewayAttention } from '@/api/gateway'
import {
  attentionSessionLabel,
  isPendingAttention,
  orderPendingAttentions,
} from '@/utils/attention-queue'

function attention(patch: Partial<GatewayAttention>): GatewayAttention {
  return {
    id: 'att-default',
    kind: 'approval',
    sessionId: 'session-a',
    title: '需要确认',
    detail: '',
    questions: [],
    owner: 'bridge',
    status: 'pending',
    outcome: null,
    createdAt: 1,
    expiresAt: null,
    remainingMs: 0,
    ...patch,
  }
}

describe('attention-queue', () => {
  it('只保留 pending 的审批和有问题的提问', () => {
    expect(isPendingAttention(attention({ status: 'decided' }))).toBe(false)
    expect(isPendingAttention(attention({ status: 'expired' }))).toBe(false)
    expect(isPendingAttention(attention({ kind: 'approval', status: 'pending' }))).toBe(true)
    expect(isPendingAttention(attention({ kind: 'question', status: 'pending', questions: [] }))).toBe(false)
    expect(isPendingAttention(attention({
      kind: 'question',
      status: 'pending',
      questions: [{ id: 'q1', question: '选哪个？', options: [], multiSelect: false }],
    }))).toBe(true)
  })

  it('按创建时间排队，当前关注的会话排最前', () => {
    const items = [
      attention({ id: 'late', sessionId: 'session-b', createdAt: 300 }),
      attention({ id: 'early', sessionId: 'session-a', createdAt: 100 }),
      attention({ id: 'middle', sessionId: 'session-c', createdAt: 200 }),
    ]
    expect(orderPendingAttentions(items).map((item) => item.id)).toEqual(['early', 'middle', 'late'])
    expect(orderPendingAttentions(items, 'session-c').map((item) => item.id)).toEqual([
      'middle', 'early', 'late',
    ])
    // 没有匹配的焦点会话时保持时间顺序。
    expect(orderPendingAttentions(items, 'session-x').map((item) => item.id)).toEqual([
      'early', 'middle', 'late',
    ])
  })

  it('过滤掉已结算项后再排队', () => {
    const items = [
      attention({ id: 'done', status: 'answered', createdAt: 50 }),
      attention({ id: 'pending', status: 'pending', createdAt: 100 }),
    ]
    expect(orderPendingAttentions(items).map((item) => item.id)).toEqual(['pending'])
  })

  it('会话名优先用标题，缺省用短 id', () => {
    expect(attentionSessionLabel('session-1234567890', '修复登录')).toBe('修复登录')
    expect(attentionSessionLabel('session-1234567890')).toBe('会话 12345678')
    expect(attentionSessionLabel('', '')).toBe('未知会话')
  })
})
