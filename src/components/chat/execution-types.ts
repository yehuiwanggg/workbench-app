export interface ExecutionStep {
  key: string
  label: string
  status: 'running' | 'ok' | 'error'
  meta?: string
}

/** 执行结束摘要统一用「几分几秒」，和 DSH 的「已完成，用时 54分54秒」一致。 */
export function formatExecutionDuration(durationMs: number): string {
  const totalSeconds = Math.max(1, Math.round(Math.max(0, durationMs) / 1000))
  if (totalSeconds < 60) return `${totalSeconds}秒`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return `${minutes}分${seconds}秒`
  const hours = Math.floor(minutes / 60)
  return `${hours}小时${minutes % 60}分${seconds}秒`
}
