/**
 * 执行摘要的计时来源：只认时间线里的 turn/start 与 turn/end。
 *
 * 不能用「进入页面那一刻」的本机时间兜底：中途进入正在执行的会话会从 0 开始，
 * 离开再进来又会重置；完成用时也应该由 turn/start、turn/end 两条事件算出来。
 */
export interface TimelineTimingItem {
  type?: string
  kind?: string
  time?: number
  seq?: number
}

/** DSH 事件里的 time 可能是秒或毫秒；统一成毫秒，缺省才退回本机时间。 */
export function eventTime(value?: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1_000_000_000_000 ? value * 1000 : value
  }
  return Date.now()
}

export interface OpenTurn {
  startedAt: number
  /** 本轮第一条 assistant 的 seq，用来挂「已完成，用时」。 */
  anchorSeq?: number
}

/** 时间线里最后一次尚未结束的轮次（turn/start 之后没有 turn/end）。 */
export function openTurnOf(items: readonly TimelineTimingItem[]): OpenTurn | null {
  let startedAt: number | null = null
  let anchorSeq: number | undefined
  for (const item of items) {
    if (item.type === 'turn/start') {
      startedAt = eventTime(item.time)
      anchorSeq = undefined
      continue
    }
    if (item.kind === 'assistant' && startedAt !== null && anchorSeq === undefined && typeof item.seq === 'number') {
      anchorSeq = item.seq
      continue
    }
    if (item.type === 'turn/end' && startedAt !== null) {
      startedAt = null
      anchorSeq = undefined
    }
  }
  return startedAt === null ? null : { startedAt, anchorSeq }
}

/**
 * 时间线被截断、找不到 turn/start 时的兜底：只有最后一条就是刚发出的用户消息，
 * 才能安全地用它的时间；否则宁可先不显示计时，也不能借上一轮的时间算大。
 */
export function fallbackStartOf(items: readonly TimelineTimingItem[]): number | null {
  const last = items[items.length - 1]
  return last !== undefined && last.kind === 'user' ? eventTime(last.time) : null
}