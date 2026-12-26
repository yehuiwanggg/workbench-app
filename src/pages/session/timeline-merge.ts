import type { GatewayTimelineItem } from '@/api/gateway'
import {
  limitToLastTurns,
  mergeAdjacentAssistants,
  toChatItems,
} from '@/components/chat/timeline-items'
import type { ChatTimelineItem } from '@/components/chat/turn-model'
import { userMessageText } from '@/utils/user-message'

export interface TimelineMergeResult {
  /** 合并后可直接渲染的消息（含还没被服务端回显的本地占位）。 */
  items: ChatTimelineItem[]
  total: number
  shown: number
  /** 截断之外还有更早的对话轮次；工具、思考、提示条不算轮次。 */
  hasEarlier: boolean
}

export interface TimelineMergeInput {
  /** 本次从网关拿到的原始时间线条目（可能只是最近一页）。 */
  items: GatewayTimelineItem[]
  /** 页面当前已经显示的消息，包含本地乐观占位（key 以 local- 开头）。 */
  current: ChatTimelineItem[]
  /** 只保留最近几轮用户消息；0 表示不截断。 */
  limitLatest?: number
}

/**
 * 合并时间线增量与本地乐观消息。
 * - 轮询会重复返回最近一页：已有 key 允许更新，未加载过的旧 key 不借轮询偷偷补进列表。
 * - 服务端回显可能比本地乐观消息晚一拍：回显前保留本地占位，回显后按条数消费掉对应占位。
 *   不能只按文本去重：连续两条纯图片消息文本都是空，会被一次性全部清掉。
 */
export function mergeTimeline(input: TimelineMergeInput): TimelineMergeResult {
  const { items, current: currentMessages, limitLatest = 0 } = input
  const next = toChatItems(items)
  const current = currentMessages.filter((item) => !item.key.startsWith('local-'))
  const maxSeq = current.reduce<number | undefined>((max, item) => {
    if (item.seq === undefined) return max
    return max === undefined ? item.seq : Math.max(max, item.seq)
  }, undefined)
  const byKey = new Map(current.map((item) => [item.key, item]))
  for (const item of next) {
    // 轮询会重复返回最近一页；已有 key 允许更新流式文本，未加载过的旧 key 不能借轮询偷偷补进列表。
    if (item.seq !== undefined && maxSeq !== undefined && item.seq < maxSeq && !byKey.has(item.key)) continue
    byKey.set(item.key, item)
  }
  const merged = mergeAdjacentAssistants(Array.from(byKey.values()))
  const { kept: limited, hasEarlier } = limitLatest > 0
    ? limitToLastTurns(merged, limitLatest)
    : { kept: merged, hasEarlier: false }

  // 服务端回显会在用户文本后面追加「[文件]」「[图片]」标记，本地乐观消息只拼了文档名，
  // 两边都先裁成「用户输入的文字」再比对；每条回显只消费一条本地占位。
  const echoed = new Map<string, number>()
  for (const item of limited) {
    if (item.role !== 'user') continue
    const text = userMessageText(item.text)
    echoed.set(text, (echoed.get(text) ?? 0) + 1)
  }
  const pending = currentMessages.filter((item) => item.key.startsWith('local-'))
  const keptPending = pending.filter((item) => {
    const text = userMessageText(item.text)
    const count = echoed.get(text) ?? 0
    if (count <= 0) return true
    echoed.set(text, count - 1)
    return false
  })
  return {
    items: [...limited, ...keptPending],
    total: merged.length,
    shown: limited.length,
    hasEarlier,
  }
}
