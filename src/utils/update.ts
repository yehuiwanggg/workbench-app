/** 回到前台时的静默更新检查节流：6 小时内不重复自动检查。 */
export const FOREGROUND_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

export function shouldCheckUpdateOnForeground(
  lastCheckAt: number,
  now = Date.now(),
  interval = FOREGROUND_UPDATE_CHECK_INTERVAL_MS,
): boolean {
  if (!Number.isFinite(lastCheckAt) || lastCheckAt <= 0) return true
  return now - lastCheckAt >= interval
}
