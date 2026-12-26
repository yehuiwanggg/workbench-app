import { describe, expect, it } from 'vitest'
import { DEFAULT_APPEARANCE, normalizeAppearance, resolveTheme } from '@/utils/appearance'

describe('appearance', () => {
  it('非法偏好回退默认值，合法值原样保留', () => {
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(normalizeAppearance({ theme: 'dark', fontScale: 'large' })).toEqual({ theme: 'dark', fontScale: 'large' })
    expect(normalizeAppearance({ theme: 'neon', fontScale: 3 })).toEqual(DEFAULT_APPEARANCE)
  })

  it('跟随系统按系统深浅解析，手动选择优先', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})
