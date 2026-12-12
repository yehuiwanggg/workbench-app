import { describe, expect, it } from 'vitest'
import { eventTime, fallbackStartOf, openTurnOf } from '../turn-timing'

describe('openTurnOf', () => {
  it('返回最后一次未结束轮次的开始时间和首条 assistant 的 seq', () => {
    const open = openTurnOf([
      { type: 'turn/start', time: 1_700_000_000_000 },
      { kind: 'assistant', seq: 1, time: 1_700_000_001_000 },
      { kind: 'tool', seq: 2, time: 1_700_000_002_000 },
    ])
    expect(open).toEqual({ startedAt: 1_700_000_000_000, anchorSeq: 1 })
  })

  it('最后一轮已经 turn/end 时返回 null', () => {
    expect(
      openTurnOf([
        { type: 'turn/start', time: 1_700_000_000_000 },
        { kind: 'assistant', seq: 1, time: 1_700_000_001_000 },
        { type: 'turn/end', time: 1_700_000_003_000 },
      ]),
    ).toBeNull()
  })

  it('秒级时间戳统一成毫秒', () => {
    const open = openTurnOf([{ type: 'turn/start', time: 1_700_000_000 }])
    expect(open?.startedAt).toBe(1_700_000_000_000)
  })
})

describe('fallbackStartOf', () => {
  it('最后一条是用户消息时才兜底', () => {
    expect(fallbackStartOf([{ kind: 'assistant', time: 1 }])).toBeNull()
    expect(fallbackStartOf([{ kind: 'user', time: 1_700_000_000_000 }])).toBe(1_700_000_000_000)
  })
})

describe('eventTime', () => {
  it('缺失时间时退回本机时间，保证不会得到 0', () => {
    expect(eventTime(undefined)).toBeGreaterThan(0)
    expect(eventTime(0)).toBeGreaterThan(0)
  })
})