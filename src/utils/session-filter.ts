import type { GatewaySession } from '@/api/gateway'
import { projectName } from '@/services/session-projects'
import { isSessionUnread } from '@/services/session-preferences'

export type SessionFilter = 'all' | 'running' | 'unread' | 'favorite'

export interface SessionListQuery {
  query: string
  project: string
  filter: SessionFilter
  pinned: string[]
  favorites: string[]
  lastRead: Record<string, number>
}

/** 运行中的会话排最前；其余按最后回复时间倒序，没有回复就退回更新时间。 */
export function sessionStamp(session: GatewaySession): number {
  if (session.running) return Number.MAX_SAFE_INTEGER
  return session.lastReplyAt ?? session.updatedAt ?? 0
}

/** 置顶优先，其次按活跃时间；同一时间保持原顺序（sort 在稳定排序下不交换）。 */
export function sortSessions(sessions: GatewaySession[], pinned: string[] = []): GatewaySession[] {
  const pinnedSet = new Set(pinned)
  return [...sessions].sort((a, b) => {
    const pinA = pinnedSet.has(a.id) ? 1 : 0
    const pinB = pinnedSet.has(b.id) ? 1 : 0
    if (pinA !== pinB) return pinB - pinA
    return sessionStamp(b) - sessionStamp(a)
  })
}

export function filterSessions(sessions: GatewaySession[], options: SessionListQuery): GatewaySession[] {
  const query = options.query.trim().toLowerCase()
  const favoriteSet = new Set(options.favorites)
  const matched = sessions.filter((item) => {
    if (options.project !== '' && item.cwd !== options.project) return false
    if (options.filter === 'running' && !item.running) return false
    if (options.filter === 'unread' && !isSessionUnread(item, options.lastRead)) return false
    if (options.filter === 'favorite' && !favoriteSet.has(item.id)) return false
    if (query === '') return true
    const haystack = `${item.title} ${projectName(item.cwd)} ${item.cwd}`.toLowerCase()
    return haystack.includes(query)
  })
  return sortSessions(matched, options.pinned)
}

export function countByFilter(
  sessions: GatewaySession[],
  favorites: string[],
  lastRead: Record<string, number>,
  project: string,
): Record<SessionFilter, number> {
  const favoriteSet = new Set(favorites)
  let running = 0
  let unread = 0
  let favorite = 0
  let all = 0
  for (const item of sessions) {
    if (project !== '' && item.cwd !== project) continue
    all += 1
    if (item.running) running += 1
    if (isSessionUnread(item, lastRead)) unread += 1
    if (favoriteSet.has(item.id)) favorite += 1
  }
  return { all, running, unread, favorite }
}
