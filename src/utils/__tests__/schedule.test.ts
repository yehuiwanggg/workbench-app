import { describe, expect, it } from 'vitest'
import { describeSchedule, formatScheduleTime, scheduleStatusText } from '@/utils/schedule'

describe('schedule helpers', () => {
  it('描述四种调度类型', () => {
    expect(describeSchedule({ kind: 'once' })).toBe('一次')
    expect(describeSchedule({ kind: 'interval', everyMinutes: 30 })).toBe('每 30 分钟')
    expect(describeSchedule({ kind: 'daily', time: '09:00' })).toBe('每天 09:00')
    expect(describeSchedule({ kind: 'weekly', weekday: 1, time: '08:30' })).toBe('每周一 08:30')
  })

  it('下次执行时间相对/绝对格式化', () => {
    const now = new Date(2026, 11, 26, 10, 0, 0, 0).getTime()
    expect(formatScheduleTime(null, now)).toBe('—')
    expect(formatScheduleTime(now - 1, now)).toBe('即将执行')
    expect(formatScheduleTime(now + 30_000, now)).toBe('不到 1 分钟后')
    expect(formatScheduleTime(now + 5 * 60_000, now)).toBe('5 分钟后')
    expect(formatScheduleTime(now + 3 * 3_600_000, now)).toBe('3 小时后')
    expect(formatScheduleTime(new Date(2026, 11, 28, 9, 5).getTime(), now)).toBe('12-28 09:05')
  })

  it('状态文案区分暂停、失败与成功', () => {
    expect(scheduleStatusText({ enabled: false, lastStatus: null, lastError: '' })).toBe('已暂停')
    expect(scheduleStatusText({ enabled: true, lastStatus: 'error', lastError: '会话不存在' })).toBe('上次失败：会话不存在')
    expect(scheduleStatusText({ enabled: true, lastStatus: 'ok', lastError: '' })).toBe('上次执行成功')
    expect(scheduleStatusText({ enabled: true, lastStatus: null, lastError: '' })).toBe('等待首次执行')
  })
})
