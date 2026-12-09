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
