import { describe, expect, it } from 'vitest'
import {
  DEFAULT_NOTIFY_SETTINGS,
  isQuietTime,
  isWorkbenchMuted,
  normalizeNotifySettings,
} from '@/services/local-notify'

describe('local-notify settings', () => {
  it('缺省和坏数据回退默认值', () => {
    expect(normalizeNotifySettings(null)).toEqual(DEFAULT_NOTIFY_SETTINGS)
    expect(normalizeNotifySettings({ enabled: false, pending: 'yes' })).toEqual({
      ...DEFAULT_NOTIFY_SETTINGS,
      enabled: false,
    })
  })

  it('合法布尔值原样保留', () => {
    expect(normalizeNotifySettings({
      enabled: true, pending: false, completed: false, hideContent: true,
      quietEnabled: true, quietStart: '23:30', quietEnd: '07:15',
      mutedWorkbenchIds: ['wb1', 'wb2'],
    })).toEqual({
      enabled: true,
      pending: false,
      completed: false,
      hideContent: true,
      quietEnabled: true,
      quietStart: '23:30',
      quietEnd: '07:15',
      mutedWorkbenchIds: ['wb1', 'wb2'],
    })
  })

  it('免打扰时间格式不合法时回退默认值', () => {
    expect(normalizeNotifySettings({ quietStart: '25:00', quietEnd: '7:00' })).toMatchObject({
      quietStart: '22:00',
      quietEnd: '08:00',
    })
  })

  it('免打扰时段支持当天与跨零点', () => {
    const base = { ...DEFAULT_NOTIFY_SETTINGS, quietEnabled: true }
    const at = (hour: number, minute: number) => new Date(2026, 11, 26, hour, minute)
    expect(isQuietTime({ ...base, quietStart: '09:00', quietEnd: '12:00' }, at(10, 0))).toBe(true)
    expect(isQuietTime({ ...base, quietStart: '09:00', quietEnd: '12:00' }, at(12, 0))).toBe(false)
    expect(isQuietTime({ ...base, quietStart: '22:00', quietEnd: '08:00' }, at(23, 0))).toBe(true)
    expect(isQuietTime({ ...base, quietStart: '22:00', quietEnd: '08:00' }, at(7, 59))).toBe(true)
    expect(isQuietTime({ ...base, quietStart: '22:00', quietEnd: '08:00' }, at(8, 0))).toBe(false)
    expect(isQuietTime({ ...base, quietStart: '08:00', quietEnd: '08:00' }, at(8, 0))).toBe(false)
    expect(isQuietTime({ ...base, quietEnabled: false }, at(23, 0))).toBe(false)
  })

  it('按工作台静音列表会去重并过滤非法项', () => {
    const settings = normalizeNotifySettings({ mutedWorkbenchIds: [' wb1 ', 'wb1', 3, '', 'wb2'] })
    expect(settings.mutedWorkbenchIds).toEqual(['wb1', 'wb2'])
    expect(isWorkbenchMuted(settings, 'wb1')).toBe(true)
    expect(isWorkbenchMuted(settings, 'wb3')).toBe(false)
    expect(isWorkbenchMuted(settings, undefined)).toBe(false)
  })
})
