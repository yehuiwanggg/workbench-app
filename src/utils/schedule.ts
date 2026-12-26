import type { GatewaySchedule } from '@/api/gateway'

export const SCHEDULE_KIND_LABELS: Record<GatewaySchedule['kind'], string> = {
  once: '一次',
  interval: '间隔',
  daily: '每天',
  weekly: '每周',
}

export const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

type ScheduleShape = Pick<GatewaySchedule, 'kind' | 'time' | 'weekday' | 'everyMinutes'>

export function describeSchedule(schedule: ScheduleShape): string {
  if (schedule.kind === 'once') return '一次'
  if (schedule.kind === 'interval') return `每 ${schedule.everyMinutes ?? '?'} 分钟`
  if (schedule.kind === 'daily') return `每天 ${schedule.time ?? '?'}`
  if (schedule.kind === 'weekly') {
    return `每${WEEKDAY_LABELS[schedule.weekday ?? 0] ?? '?'} ${schedule.time ?? '?'}`
  }
  return ''
}

/** 下次执行时间的相对描述；超过一天显示具体日期时间。 */
export function formatScheduleTime(ms: number | null | undefined, now = Date.now()): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—'
  const diff = ms - now
  if (diff <= 0) return '即将执行'
  if (diff < 60_000) return '不到 1 分钟后'
  if (diff < 3_600_000) return `${Math.ceil(diff / 60_000)} 分钟后`
  if (diff < 86_400_000) return `${Math.ceil(diff / 3_600_000)} 小时后`
  const date = new Date(ms)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hour}:${minute}`
}

export function scheduleStatusText(schedule: Pick<GatewaySchedule, 'enabled' | 'lastStatus' | 'lastError'>): string {
  if (!schedule.enabled) return '已暂停'
  if (schedule.lastStatus === 'error') return `上次失败：${schedule.lastError || '未知错误'}`
  if (schedule.lastStatus === 'ok') return '上次执行成功'
  return '等待首次执行'
}
