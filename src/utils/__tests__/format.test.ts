import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messageTime, relativeTime } from '../format'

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

describe('messageTime', () => {
  const now = new Date('2026-12-14T15:00:00+08:00').getTime()

  it('当天只显示时分', () => {
    expect(messageTime(new Date('2026-12-14T10:20:00+08:00').getTime(), now)).toBe('10:20')
  })

  it('昨天带「昨天」', () => {
    expect(messageTime(new Date('2026-12-13T18:05:00+08:00').getTime(), now)).toBe('昨天 18:05')
  })

  it('更早补月日，跨年补年份', () => {
    expect(messageTime(new Date('2026-03-02T09:07:00+08:00').getTime(), now)).toBe('03-02 09:07')
    expect(messageTime(new Date('2025-12-31T23:59:00+08:00').getTime(), now)).toBe('2025-12-31 23:59')
  })

  it('无效时间返回空串', () => {
    expect(messageTime(0, now)).toBe('')
    expect(messageTime(Number.NaN, now)).toBe('')
  })
})
