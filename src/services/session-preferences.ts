import type { GatewaySession } from '@/api/gateway'

/** 会话列表的本机偏好：置顶、收藏和已读基线，按工作台绑定分开存。 */
export interface SessionPrefs {
  pinned: string[]
  favorites: string[]
  /** 会话 id → 用户最后一次看到该会话时的最后回复/更新时间（毫秒）。 */
  lastRead: Record<string, number>
}

const STORAGE_PREFIX = 'workbench.sessions.prefs.v1:'

export function emptySessionPrefs(): SessionPrefs {
  return { pinned: [], favorites: [], lastRead: {} }
}

function stringIds(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string' && id !== '')
    : []
}

function readLastRead(value: unknown): Record<string, number> {
  if (value === null || typeof value !== 'object') return {}
  const result: Record<string, number> = {}
  for (const [id, stamp] of Object.entries(value as Record<string, unknown>)) {
    if (typeof stamp === 'number' && Number.isFinite(stamp)) result[id] = stamp
  }
  return result
}

/** 存储内容可能来自旧版本或被手动改坏：逐字段兜底，不能把整页列表搞崩。 */
export function normalizeSessionPrefs(raw: unknown): SessionPrefs {
  if (raw === null || typeof raw !== 'object') return emptySessionPrefs()
  const value = raw as Partial<SessionPrefs>
  return {
    pinned: stringIds(value.pinned),
    favorites: stringIds(value.favorites),
    lastRead: readLastRead(value.lastRead),
  }
}

export function loadSessionPrefs(scope: string): SessionPrefs {
  try {
    if (typeof uni === 'undefined') return emptySessionPrefs()
    return normalizeSessionPrefs(uni.getStorageSync(`${STORAGE_PREFIX}${scope || 'default'}`))
  } catch {
    return emptySessionPrefs()
  }
}

export function saveSessionPrefs(scope: string, prefs: SessionPrefs): void {
  try {
    if (typeof uni === 'undefined') return
    uni.setStorageSync(`${STORAGE_PREFIX}${scope || 'default'}`, prefs)
  } catch {
    // 本机偏好写失败不影响会话列表。
  }
}

export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
}

/** 排序与已读判断都用「最后一轮回复完成时间」；运行中另算，不参与未读比较。 */
export function sessionReadStamp(session: GatewaySession): number {
  return session.lastReplyAt ?? session.updatedAt ?? 0
}

export function isSessionUnread(session: GatewaySession, lastRead: Record<string, number>): boolean {
  const stamp = sessionReadStamp(session)
  if (stamp <= 0) return false
  return stamp > (lastRead[session.id] ?? 0)
}

/**
 * 第一次在手机上看到某条会话时，把它当前的最后回复时间记为「已读基线」；
 * 之后只有更新的回复才显示未读点，不能把历史会话全部标成未读。
 */
export function withReadBaseline(prefs: SessionPrefs, sessions: GatewaySession[]): SessionPrefs {
  let changed = false
  const lastRead = { ...prefs.lastRead }
  for (const session of sessions) {
    if (lastRead[session.id] !== undefined) continue
    const stamp = sessionReadStamp(session)
    if (stamp > 0) {
      lastRead[session.id] = stamp
      changed = true
    }
  }
  return changed ? { ...prefs, lastRead } : prefs
}

export function markSessionRead(prefs: SessionPrefs, session: GatewaySession): SessionPrefs {
  const stamp = sessionReadStamp(session)
  if (stamp <= 0 || (prefs.lastRead[session.id] ?? 0) >= stamp) return prefs
  return { ...prefs, lastRead: { ...prefs.lastRead, [session.id]: stamp } }
}

/** 离开会话页时把已读时间推进到当前时刻：在会话内看到的新回复回到列表后不再算未读。 */
export function markSessionSeen(scope: string, sessionId: string, now = Date.now()): void {
  if (sessionId === '') return
  const prefs = loadSessionPrefs(scope)
  if ((prefs.lastRead[sessionId] ?? 0) >= now) return
  saveSessionPrefs(scope, { ...prefs, lastRead: { ...prefs.lastRead, [sessionId]: now } })
}
