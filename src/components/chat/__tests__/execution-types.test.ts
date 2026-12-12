import { describe, expect, it } from 'vitest'
import { formatExecutionDuration } from '@/components/chat/execution-types'

describe('formatExecutionDuration', () => {
  it('formats short runs in seconds', () => {
    expect(formatExecutionDuration(12_000)).toBe('12秒')
  })

  it('formats typical runs in minutes and seconds', () => {
    expect(formatExecutionDuration((54 * 60 + 54) * 1000)).toBe('54分54秒')
  })

  it('formats long runs with hours', () => {
    expect(formatExecutionDuration(((2 * 60 + 3) * 60 + 4) * 1000)).toBe('2小时3分4秒')
  })
})
