/** 解析系统推送点击回调里的 payload（兼容字符串/对象与 data.payload 嵌套）。 */
export function hasNativePushModule(): boolean {
  try {
    const plusApi = (globalThis as { plus?: { push?: unknown } }).plus
    return Boolean(plusApi && plusApi.push)
  } catch {
    return false
  }
}

export function parsePushPayload(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null
  let value: unknown = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown
    } catch {
      return null
    }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.payload !== undefined && record.sessionId === undefined) {
    let inner: unknown = record.payload
    if (typeof inner === 'string') {
      try {
        inner = JSON.parse(inner) as unknown
      } catch {
        return null
      }
    }
    if (inner !== null && typeof inner === 'object' && !Array.isArray(inner)) {
      return inner as Record<string, unknown>
    }
  }
  return record
}

export function pushSessionId(payload: Record<string, unknown> | null): string {
  return typeof payload?.sessionId === 'string' ? payload.sessionId : ''
}

export function pushWorkbenchId(payload: Record<string, unknown> | null): string {
  return typeof payload?.workbenchId === 'string' ? payload.workbenchId : ''
}
