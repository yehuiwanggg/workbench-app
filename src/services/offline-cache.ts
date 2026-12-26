import type { GatewaySession, GatewayTimelineItem } from '@/api/gateway'
import { accountStorageKey } from '@/services/token-store'

const SESSIONS_PREFIX = 'workbench.offline.sessions.v1'
const TIMELINE_PREFIX = 'workbench.offline.timeline.v1'
const MAX_SESSIONS = 80
const MAX_TIMELINE_ITEMS = 40
const MAX_TEXT_CHARS = 2_000

export interface CachedSessionList {
  savedAt: number
  items: GatewaySession[]
}

export interface CachedTimeline {
  savedAt: number
  items: GatewayTimelineItem[]
}

function storageKey(prefix: string, scope: string): string {
  return `${accountStorageKey(prefix)}:${encodeURIComponent(scope || 'default')}`
}

function readJson(key: string): unknown {
  try {
    if (typeof uni === 'undefined') return null
    const raw = uni.getStorageSync(key)
    if (typeof raw === 'string') return raw.trim() === '' ? null : JSON.parse(raw) as unknown
    return raw && typeof raw === 'object' ? raw : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (typeof uni === 'undefined') return
    uni.setStorageSync(key, JSON.stringify(value))
  } catch {
    // 缓存写失败不影响在线流程。
  }
}

function clip(value: unknown, max = MAX_TEXT_CHARS): string {
  const text = typeof value === 'string' ? value : ''
  return text.length > max ? text.slice(0, max) : text
}

function minimalSession(raw: unknown): GatewaySession | null {
  if (raw === null || typeof raw !== 'object') return null
  const item = raw as Partial<GatewaySession>
  if (typeof item.id !== 'string' || item.id === '') return null
  return {
    id: item.id,
    title: typeof item.title === 'string' ? item.title : '',
    cwd: typeof item.cwd === 'string' ? item.cwd : '',
    running: false,
    blank: false,
    updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0,
    ...(typeof item.lastReplyAt === 'number' ? { lastReplyAt: item.lastReplyAt } : {}),
    model: item.model ?? null,
    ...(item.permission !== undefined ? { permission: item.permission } : {}),
  }
}

export function normalizeCachedSessions(raw: unknown): CachedSessionList | null {
  if (raw === null || typeof raw !== 'object') return null
  const value = raw as { savedAt?: unknown; items?: unknown }
  if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)) return null
  if (!Array.isArray(value.items)) return null
  const items = value.items
    .map(minimalSession)
    .filter((item): item is GatewaySession => item !== null)
    .slice(0, MAX_SESSIONS)
  if (items.length === 0) return null
  return { savedAt: value.savedAt, items }
}

function clippedItem(raw: unknown): GatewayTimelineItem | null {
  if (raw === null || typeof raw !== 'object') return null
  const item = raw as GatewayTimelineItem
  if (typeof item.type !== 'string' || typeof item.kind !== 'string') return null
  return {
    ...item,
    text: clip(item.text),
    ...(typeof item.reasoning === 'string' ? { reasoning: clip(item.reasoning) } : {}),
    ...(typeof item.result === 'string' ? { result: clip(item.result) } : {}),
    ...(typeof item.arguments === 'string' ? { arguments: clip(item.arguments) } : {}),
  }
}

export function normalizeCachedTimeline(raw: unknown): CachedTimeline | null {
  if (raw === null || typeof raw !== 'object') return null
  const value = raw as { savedAt?: unknown; items?: unknown }
  if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)) return null
  if (!Array.isArray(value.items)) return null
  const items = value.items
    .map(clippedItem)
    .filter((item): item is GatewayTimelineItem => item !== null)
    .slice(-MAX_TIMELINE_ITEMS)
  if (items.length === 0) return null
  return { savedAt: value.savedAt, items }
}

/** 缓存会话列表：只存离线查看需要的字段，运行中状态不缓存。 */
export function saveSessionListCache(scope: string, sessions: GatewaySession[]): void {
  const items = sessions.map(minimalSession).filter((item): item is GatewaySession => item !== null)
  if (items.length === 0) return
  writeJson(storageKey(SESSIONS_PREFIX, scope), { savedAt: Date.now(), items: items.slice(0, MAX_SESSIONS) })
}

export function loadSessionListCache(scope: string): CachedSessionList | null {
  return normalizeCachedSessions(readJson(storageKey(SESSIONS_PREFIX, scope)))
}

/** 缓存某个会话最近的时间线（只读离线查看用），按 scope（工作台绑定 id）隔离。 */
export function saveTimelineCache(scope: string, sessionId: string, items: GatewayTimelineItem[]): void {
  if (sessionId === '' || items.length === 0) return
  writeJson(storageKey(TIMELINE_PREFIX, `${scope}:${sessionId}`), {
    savedAt: Date.now(),
    items: items.slice(-MAX_TIMELINE_ITEMS).map(clippedItem).filter((item) => item !== null),
  })
}

export function loadTimelineCache(scope: string, sessionId: string): CachedTimeline | null {
  if (sessionId === '') return null
  return normalizeCachedTimeline(readJson(storageKey(TIMELINE_PREFIX, `${scope}:${sessionId}`)))
}
