import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeTime } from '../format'

describe('relativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-09T12:00:00+08:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('把最近时间显示为刚刚', () => {
    expect(relativeTime('2026-12-09T11:59:30+08:00')).toBe('刚刚')
  })

  it('按分钟、小时、天分级', () => {
    expect(relativeTime('2026-12-09T11:55:00+08:00')).toBe('5 分钟前')
    expect(relativeTime('2026-12-09T09:00:00+08:00')).toBe('3 小时前')
    expect(relativeTime('2026-12-07T12:00:00+08:00')).toBe('2 天前')
  })

  it('超过一周显示日期，空值回退', () => {
    expect(relativeTime('2026-11-20T12:00:00+08:00')).toBe('11 月 20 日')
    expect(relativeTime(null)).toBe('从未上线')
    expect(relativeTime('not-a-date')).toBe('从未上线')
  })
})
