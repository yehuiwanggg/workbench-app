import { describe, expect, it } from 'vitest'
import type { GatewayTimelineItem } from '@/api/gateway'
import {
  isInjectedContext,
  limitToLastTurns,
  mergeAdjacentAssistants,
  toChatItems,
  toolArgumentOf,
} from '@/components/chat/timeline-items'

function item(patch: Partial<GatewayTimelineItem>): GatewayTimelineItem {
  return patch as GatewayTimelineItem
}

describe('timeline-items', () => {
  it('过滤 DSH 注入的上下文，不把记忆当用户消息', () => {
    expect(isInjectedContext('项目记忆（自动注入，仅供参考）')).toBe(true)
    expect(isInjectedContext('用户长期记忆（dsh-memory-keeper）')).toBe(true)
    expect(isInjectedContext('普通问题')).toBe(false)
    const items = toChatItems([
      item({ kind: 'user', text: '项目记忆（自动注入）', seq: 1 }),
      item({ kind: 'user', text: '真正的问题', seq: 2 }),
    ])
    expect(items.map((entry) => entry.text)).toEqual(['真正的问题'])
  })

  it('连续 assistant 片段合并成一个气泡', () => {
    const items = toChatItems([
      item({ kind: 'assistant', text: '第一段', seq: 2 }),
      item({ kind: 'assistant', text: '第二段', reasoning: '思考', seq: 3 }),
    ])
    expect(items).toHaveLength(1)
    expect(items[0]?.text).toBe('第一段\n\n第二段')
    expect(items[0]?.reasoning).toBe('思考')
  })

  it('工具调用按 callId 归并并带上中文标签', () => {
    const items = toChatItems([
      item({
        kind: 'tool',
        text: '运行测试',
        callId: 'call-1',
        toolName: 'bash',
        arguments: '{"command":"pnpm test"}',
        status: 'ok',
        seq: 4,
      }),
    ])
    expect(items[0]?.key).toBe('tool-call-1')
    expect(items[0]?.toolLabel).toBe('运行命令')
    expect(items[0]?.toolMeta).toBe('pnpm test')
    expect(items[0]?.toolStatus).toBe('ok')
  })

  it('工具参数不是 JSON 时截断原文', () => {
    expect(toolArgumentOf(item({ kind: 'tool', arguments: '  echo hello  ' }))).toBe('echo hello')
    expect(toolArgumentOf(item({ kind: 'tool', arguments: { file_path: '/tmp/a.txt' } as unknown as string }))).toBe('/tmp/a.txt')
    expect(toolArgumentOf(item({ kind: 'tool' }))).toBe('')
  })

  it('mergeAdjacentAssistants 合并跨时间线相邻的回复', () => {
    const merged = mergeAdjacentAssistants([
      { key: 'a', role: 'assistant', text: 'a' },
      { key: 'b', role: 'assistant', text: 'b' },
      { key: 'c', role: 'user', text: 'c' },
    ])
    expect(merged.map((entry) => entry.key)).toEqual(['a', 'c'])
    expect(merged[0]?.text).toBe('a\n\nb')
  })

  it('limitToLastTurns 只按用户消息切轮次', () => {
    const items = [
      { key: '1', role: 'user', text: 'q1' },
      { key: '2', role: 'assistant', text: 'a1' },
      { key: '3', role: 'user', text: 'q2' },
      { key: '4', role: 'assistant', text: 'a2' },
    ] as never
    const limited = limitToLastTurns(items, 1)
    expect(limited.hasEarlier).toBe(true)
    expect(limited.kept.map((entry) => entry.key)).toEqual(['3', '4'])
    expect(limitToLastTurns(items, 2).hasEarlier).toBe(false)
  })
})