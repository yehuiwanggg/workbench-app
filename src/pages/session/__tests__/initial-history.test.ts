import { describe, expect, it, vi } from 'vitest'
import type { GatewayTimelineItem } from '@/api/gateway'
import {
  earliestSeqOf,
  fetchInitialHistory,
  type TimelineHistoryPage,
} from '@/pages/session/initial-history'

function user(seq: number, text = `问题 ${seq}`): GatewayTimelineItem {
  return { seq, kind: 'user', text, type: 'user/message' } as GatewayTimelineItem
}

function assistant(seq: number, text = ''): GatewayTimelineItem {
  return { seq, kind: 'assistant', text, type: 'assistant/message' } as GatewayTimelineItem
}

function tool(seq: number, callId = `call-${seq}`): GatewayTimelineItem {
  return { seq, kind: 'tool', text: '运行命令', callId, toolName: 'pwsh', type: 'tool/call' } as GatewayTimelineItem
}

function page(items: GatewayTimelineItem[], hasMore: boolean): TimelineHistoryPage {
  return { items, hasMore }
}

describe('initial-history', () => {
  it('首屏已含够用户轮次时只请求一次', async () => {
    const fetchPage = vi.fn(async () =>
      page([user(1), assistant(2, '回答'), user(3), assistant(4, '回答'), user(5)], true),
    )
    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })
    expect(fetchPage).toHaveBeenCalledTimes(1)
    expect(fetchPage).toHaveBeenCalledWith(undefined)
    expect(result.pages).toBe(1)
    expect(result.hasMore).toBe(true)
    expect(result.items.map((item) => item.seq)).toEqual([1, 2, 3, 4, 5])
  })

  it('执行中的长轮次占满整页时继续往前翻到用户消息', async () => {
    const first = page(Array.from({ length: 30 }, (_, index) => tool(301 + index)), true)
    const second = page(Array.from({ length: 30 }, (_, index) => tool(271 + index)), true)
    const third = page([user(100), assistant(101, '旧回答'), user(200), assistant(201, '回答'), user(250), tool(251), assistant(252, '')], false)
    const fetchPage = vi.fn(async (beforeSeq?: number) => {
      if (beforeSeq === undefined) return first
      if (beforeSeq === 301) return second
      if (beforeSeq === 271) return third
      throw new Error(`unexpected beforeSeq ${beforeSeq}`)
    })

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })

    expect(fetchPage.mock.calls.map((call) => call[0])).toEqual([undefined, 301, 271])
    expect(result.pages).toBe(3)
    expect(result.hasMore).toBe(false)
    expect(result.items[0]?.seq).toBe(100)
    expect(result.items[result.items.length - 1]?.seq).toBe(330)
  })

  it('历史耗尽后停止翻页', async () => {
    const fetchPage = vi
      .fn<(_: number | undefined) => Promise<TimelineHistoryPage>>()
      .mockResolvedValueOnce(page([assistant(11, '步骤'), tool(12)], true))
      .mockResolvedValueOnce(page([assistant(1, '')], false))

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })

    expect(fetchPage).toHaveBeenCalledTimes(2)
    expect(result.pages).toBe(2)
    expect(result.hasMore).toBe(false)
    expect(result.items.map((item) => item.seq)).toEqual([1, 11, 12])
  })

  it('达到翻页上限后保留 hasMore 供后续下拉', async () => {
    const fetchPage = vi.fn(async (beforeSeq?: number) => {
      const base = beforeSeq === undefined ? 100 : beforeSeq
      return page([assistant(base - 10, '步骤')], true)
    })

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 3 })

    expect(fetchPage).toHaveBeenCalledTimes(3)
    expect(result.pages).toBe(3)
    expect(result.hasMore).toBe(true)
  })

  it('更早一页读取失败时保留已有内容并保持 hasMore', async () => {
    const fetchPage = vi
      .fn<(_: number | undefined) => Promise<TimelineHistoryPage>>()
      .mockResolvedValueOnce(page([assistant(31, '步骤'), tool(32)], true))
      .mockRejectedValueOnce(new Error('network'))

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })

    expect(result.pages).toBe(1)
    expect(result.hasMore).toBe(true)
    expect(result.items.map((item) => item.seq)).toEqual([31, 32])
  })

  it('注入的上下文用户消息不算轮次', async () => {
    const fetchPage = vi
      .fn<(_: number | undefined) => Promise<TimelineHistoryPage>>()
      .mockResolvedValueOnce(
        page(
          [
            user(11, '项目记忆（自动注入，仅供参考）'),
            assistant(12, '回答'),
            user(13, '项目记忆（自动注入，仅供参考）'),
            assistant(14, '回答'),
            user(15, '项目记忆（自动注入，仅供参考）'),
          ],
          true,
        ),
      )
      .mockResolvedValueOnce(
        page(
          [user(1, 'q1'), assistant(2, 'a1'), user(3, 'q2'), assistant(4, 'a2'), user(5, 'q3')],
          false,
        ),
      )

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })

    expect(fetchPage).toHaveBeenCalledTimes(2)
    expect(result.pages).toBe(2)
    expect(result.hasMore).toBe(false)
    expect(result.items[0]?.seq).toBe(1)
  })

  it('服务端没有往回推进 seq 时停止，避免死循环', async () => {
    const fetchPage = vi.fn(async () => page([tool(50)], true))

    const result = await fetchInitialHistory({ fetchPage, minTurns: 3, maxPages: 8 })

    expect(fetchPage).toHaveBeenCalledTimes(2)
    expect(result.pages).toBe(2)
    expect(result.hasMore).toBe(true)
  })

  it('earliestSeqOf 忽略无 seq 的条目', () => {
    expect(earliestSeqOf([{ kind: 'assistant', text: 'a' } as GatewayTimelineItem, tool(5), user(3)])).toBe(3)
    expect(earliestSeqOf([])).toBeUndefined()
  })
})
