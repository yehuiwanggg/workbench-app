export function relativeTime(iso: string | null): string {
  if (!iso) return '从未上线'
  const time = new Date(iso).getTime()
  if (Number.isNaN(time)) return '从未上线'
  const diff = Date.now() - time
  if (diff < 60_000) return '刚刚'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`
  const date = new Date(time)
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
}

export function accountLabel(name: string | undefined, username: string | undefined): string {
  if (name && name !== username) return name
  return username ?? ''
}

/**
 * 消息页脚时间：当天只显示时分，昨天补「昨天」，更早补日期，跨年再补年份。
 * 会话可能跨天，只有时分看不出是哪天。
 */
export function messageTime(ms: number, now: number = Date.now()): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const date = new Date(ms)
  const current = new Date(now)
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const sameDay = (a: Date, b: Date): boolean =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (sameDay(date, current)) return hhmm
  const yesterday = new Date(current.getFullYear(), current.getMonth(), current.getDate() - 1)
  if (sameDay(date, yesterday)) return `昨天 ${hhmm}`
  const monthDay = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  if (date.getFullYear() === current.getFullYear()) return `${monthDay} ${hhmm}`
  return `${date.getFullYear()}-${monthDay} ${hhmm}`
}
