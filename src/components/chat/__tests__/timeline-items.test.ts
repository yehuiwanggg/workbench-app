import { describe, expect, it } from 'vitest'
import type { GatewayTimelineItem } from '@/api/gateway'
import {
  failureTextOf,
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

  it('连续 assistant 片段合并时保留并去重 imageRefs', () => {
    const first = { attachmentId: 'file-a', mediaType: 'image/png', name: 'a.png' }
    const second = { attachmentId: 'file-b', mediaType: 'image/png', name: 'b.png' }
    const items = toChatItems([
      item({ kind: 'assistant', text: '第一段', imageRefs: [first], seq: 2 }),
      item({ kind: 'assistant', text: '第二段', imageRefs: [first, second], seq: 3 }),
    ])
    expect(items).toHaveLength(1)
    expect(items[0]?.imageRefs?.map((ref) => ref.attachmentId)).toEqual(['file-a', 'file-b'])

    const merged = mergeAdjacentAssistants([
      { key: 'a', role: 'assistant', text: 'a', imageRefs: [first] },
      { key: 'b', role: 'assistant', text: 'b', imageRefs: [second] },
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0]?.imageRefs?.map((ref) => ref.attachmentId)).toEqual(['file-a', 'file-b'])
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

  it('turn/end 的模型异常转成错误条目，已知错误码用中文文案', () => {
    const items = toChatItems([
      item({ kind: 'error', status: 'error', text: 'quota exhausted', code: 'QUOTA', seq: 7, time: 100 }),
      item({ kind: 'error', status: 'error', text: '', code: 'INTERRUPTED', seq: 8 }),
      item({ kind: 'error', status: 'error', text: 'provider said no', seq: 9 }),
    ])
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({
      role: 'error',
      key: '7-error',
      code: 'QUOTA',
      text: '当前请求的额度已用尽',
      time: 100,
    })
    expect(items[1]).toMatchObject({ role: 'error', code: 'INTERRUPTED' })
    expect(items[1]?.text).toContain('本轮已中止')
    expect(items[2]).toMatchObject({ role: 'error', text: 'provider said no' })
    expect(items[2]?.code).toBeUndefined()
  })

  it('failureTextOf 映射鉴权/额度/中断错误码，未知错误保留原文', () => {
    expect(failureTextOf('', 'QUOTA')).toBe('当前请求的额度已用尽')
    expect(failureTextOf('', 'ACCOUNT_QUOTA')).toBe('当前请求的额度已用尽')
    expect(failureTextOf('', 'AUTH')).toBe('API 密钥无效')
    expect(failureTextOf('secret leak', 'AUTH')).toBe('API 密钥无效')
    expect(failureTextOf('', 'ACCOUNT_SIGNED_OUT')).toContain('退出 DeepSeek 登录')
    expect(failureTextOf('boom', 'PI_AI_ERROR')).toBe('boom')
    expect(failureTextOf('', undefined)).toBe('模型请求失败，请稍后重试')
  })

  it('llm/retry 转成运行步骤里的重试项', () => {
    const items = toChatItems([
      item({ kind: 'retry', status: 'retry', text: 'rate limited', code: 'RATE_LIMIT', retry: 2, maxRetries: 5, seq: 11 }),
      item({ kind: 'retry', status: 'retry', text: 'quota exhausted', code: 'QUOTA', retry: 3, seq: 12 }),
    ])
    expect(items[0]).toMatchObject({
      role: 'note',
      noteLabel: '重试 2/5',
      noteStatus: 'error',
      text: 'rate limited',
      key: '11-retry',
    })
    expect(items[1]).toMatchObject({ role: 'note', noteLabel: '重试 3' })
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