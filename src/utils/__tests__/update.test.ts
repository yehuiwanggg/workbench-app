import { describe, expect, it } from 'vitest'
import { FOREGROUND_UPDATE_CHECK_INTERVAL_MS, shouldCheckUpdateOnForeground } from '@/utils/update'

describe('update check throttling', () => {
  it('从未检查过时应当检查', () => {
    expect(shouldCheckUpdateOnForeground(0, 1_000_000)).toBe(true)
    expect(shouldCheckUpdateOnForeground(Number.NaN, 1_000_000)).toBe(true)
  })

  it('6 小时内不重复检查，超过 6 小时再检查', () => {
    const now = 10 * 60 * 60 * 1000
    expect(shouldCheckUpdateOnForeground(now - 60_000, now)).toBe(false)
    expect(shouldCheckUpdateOnForeground(now - FOREGROUND_UPDATE_CHECK_INTERVAL_MS + 1, now)).toBe(false)
    expect(shouldCheckUpdateOnForeground(now - FOREGROUND_UPDATE_CHECK_INTERVAL_MS, now)).toBe(true)
  })

  it('支持自定义间隔', () => {
    expect(shouldCheckUpdateOnForeground(1000, 2000, 500)).toBe(true)
    expect(shouldCheckUpdateOnForeground(1000, 1400, 500)).toBe(false)
  })
})
