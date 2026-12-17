import type { GatewayTimelineItem } from '@/api/gateway'
import { toChatItems } from '@/components/chat/timeline-items'

export interface TimelineHistoryPage {
  items: GatewayTimelineItem[]
  hasMore?: boolean
}

export interface FetchInitialHistoryOptions<T extends TimelineHistoryPage> {
  fetchPage: (beforeSeq?: number) => Promise<T>
  /** 首屏希望至少拿到的用户轮次数。 */
  minTurns: number
  /** 最多往前翻几页，避免超长执行轮次把所有历史都拉进首屏。 */
  maxPages: number
}

export interface InitialHistory {
  /** 按旧 → 新拼好的原始时间线条目。 */
  items: GatewayTimelineItem[]
  /** 最旧一页是否还有更早的历史。 */
  hasMore: boolean
  pages: number
}

/** 原始时间线条目里最小的 seq；用于 beforeSeq 往前翻页。 */
export function earliestSeqOf(items: readonly GatewayTimelineItem[]): number | undefined {
  let earliest: number | undefined
  for (const item of items) {
    if (typeof item.seq !== 'number' || !Number.isFinite(item.seq)) continue
    if (earliest === undefined || item.seq < earliest) earliest = item.seq
  }
  return earliest
}

function userTurnCount(items: GatewayTimelineItem[]): number {
  let count = 0
  for (const item of toChatItems(items)) {
    if (item.role === 'user') count += 1
  }
  return count
}

/**
 * 读取首屏时间线。
 *
 * DSH 的时间线按「消息条数」往回截断；一个执行中的长轮次会产生大量助手步骤/工具事件，
 * 最新一页可能整页都属于当前轮次、一个用户消息都没有。只取一页再按用户消息切轮次，
 * 首屏就只剩执行面板和「加载更多历史」。这里继续用 beforeSeq 往前翻，直到凑够最近
 * 几轮或历史耗尽；更早一页读取失败时保留已有内容，hasMore 保持 true 供用户重试。
 */
export async function fetchInitialHistory<T extends TimelineHistoryPage>(
  options: FetchInitialHistoryOptions<T>,
): Promise<InitialHistory> {
  const maxPages = Math.max(1, Math.floor(options.maxPages))
  const first = await options.fetchPage(undefined)
  let items = [...first.items]
  let hasMore = first.hasMore === true
  let pages = 1
  let earliest = earliestSeqOf(items)

  while (hasMore && pages < maxPages && userTurnCount(items) < options.minTurns) {
    if (earliest === undefined) break
    let older: T
    try {
      older = await options.fetchPage(earliest)
    } catch {
      hasMore = true
      break
    }
    if (older.items.length === 0) {
      hasMore = older.hasMore === true
      break
    }
    const olderEarliest = earliestSeqOf(older.items)
    items = [...older.items, ...items]
    pages += 1
    hasMore = older.hasMore === true
    // 服务端没有往回推进时停止，避免死循环。
    if (olderEarliest === undefined || olderEarliest >= earliest) break
    earliest = olderEarliest
  }

  return { items, hasMore, pages }
}
