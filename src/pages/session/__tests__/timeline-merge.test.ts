import { describe, expect, it } from 'vitest'
import type { GatewayTimelineItem } from '@/api/gateway'
import type { ChatTimelineItem } from '@/components/chat/turn-model'
import { mergeTimeline } from '../timeline-merge'

function item(patch: Partial<GatewayTimelineItem>): GatewayTimelineItem {
  return patch as GatewayTimelineItem
}

function pending(key: string, text = '', image = false): ChatTimelineItem {
  return {
    key,
    role: 'user',
    text,
    pending: true,
    ...(image ? { imageRefs: [{ attachmentId: 'img-1', mediaType: 'image/png' }] } : {}),
  }
}

describe('mergeTimeline', () => {
  it('连续两条纯图片消息的回显各自只消费一条本地占位', () => {
    const local = [pending('local-1', '', true), pending('local-2', '', true)]
    const one = mergeTimeline({
      items: [item({ kind: 'user', text: '[图片]', seq: 10 })],
      current: local,
    })
    expect(one.items.filter((entry) => entry.key.startsWith('local-'))).toHaveLength(1)

    const two = mergeTimeline({
      items: [
        item({ kind: 'user', text: '[图片]', seq: 10 }),
        item({ kind: 'user', text: '[图片]', seq: 11 }),
      ],
      current: local,
    })
    expect(two.items.filter((entry) => entry.key.startsWith('local-'))).toHaveLength(0)
    expect(two.items.filter((entry) => entry.role === 'user')).toHaveLength(2)
  })

  it('带文件标记的回显能消费掉本地占位，不会留下两条气泡', () => {
    const local = [pending('local-1', '[文件] a.txt')]
    const result = mergeTimeline({
      items: [item({ kind: 'user', text: '[文件] a.txt', seq: 12 })],
      current: local,
    })
    expect(result.items.filter((entry) => entry.key.startsWith('local-'))).toHaveLength(0)
    expect(result.items).toHaveLength(1)
  })

  it('轮询重复返回旧页时不把未加载过的旧消息偷偷补进列表', () => {
    const current: ChatTimelineItem[] = [
      { key: '5-user', role: 'user', text: '新消息', seq: 5 },
      { key: '6-assistant', role: 'assistant', text: '回复', seq: 6 },
    ]
    const result = mergeTimeline({
      items: [
        item({ kind: 'user', text: '更早的消息', seq: 2 }),
        item({ kind: 'assistant', text: '更早的回复', seq: 3 }),
        item({ kind: 'user', text: '新消息', seq: 5 }),
      ],
      current,
    })
    expect(result.items.map((entry) => entry.key)).toEqual(['5-user', '6-assistant'])
  })

  it('截断只按用户轮次，并报告还有更早历史', () => {
    const items: GatewayTimelineItem[] = [
      item({ kind: 'user', text: '第一轮', seq: 1 }),
      item({ kind: 'assistant', text: '答一', seq: 2 }),
      item({ kind: 'user', text: '第二轮', seq: 3 }),
      item({ kind: 'assistant', text: '答二', seq: 4 }),
      item({ kind: 'user', text: '第三轮', seq: 5 }),
    ]
    const result = mergeTimeline({ items, current: [], limitLatest: 2 })
    expect(result.hasEarlier).toBe(true)
    expect(result.items.map((entry) => entry.text)).toEqual(['第二轮', '答二', '第三轮'])
  })
})
