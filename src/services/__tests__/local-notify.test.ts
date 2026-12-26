import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTIFY_SETTINGS, normalizeNotifySettings } from '@/services/local-notify'

describe('local-notify settings', () => {
  it('缺省和坏数据回退默认值', () => {
    expect(normalizeNotifySettings(null)).toEqual(DEFAULT_NOTIFY_SETTINGS)
    expect(normalizeNotifySettings({ enabled: false, pending: 'yes' })).toEqual({
      ...DEFAULT_NOTIFY_SETTINGS,
      enabled: false,
    })
  })

  it('合法布尔值原样保留', () => {
    expect(normalizeNotifySettings({ enabled: true, pending: false, completed: false, hideContent: true })).toEqual({
      enabled: true,
      pending: false,
      completed: false,
      hideContent: true,
    })
  })
})
