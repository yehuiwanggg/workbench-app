import type { GatewayAttention, GatewaySession } from '@/api/gateway'
import { isPendingAttention } from '@/utils/attention-queue'

export interface HomePendingRow {
  id: string
  kind: 'question' | 'approval'
  sessionId: string
  sessionTitle: string
  title: string
  detail: string
  createdAt: number
}

export interface HomeSessionRow {
  id: string
  title: string
  project: string
  cwd: string
  stamp: number
}

export interface HomeOverview {
  pending: HomePendingRow[]
  running: HomeSessionRow[]
  recent: HomeSessionRow[]
}

function sessionTitleOf(sessionId: string, titles: Map<string, string>): string {
  const title = titles.get(sessionId)?.trim() ?? ''
  if (title !== '') return title
  const short = sessionId.replace(/^session-/, '')
  return short === '' ? '未知会话' : `会话 ${short.slice(0, 8)}`
}

function stampOf(session: GatewaySession): number {
  return session.lastReplyAt ?? session.updatedAt ?? 0
}

/**
 * 首页只做「现在需要你做什么」的汇总：
 * - 待处理：提问/授权，按创建时间从早到晚（先到期的排前面）；
 * - 执行中：running 的会话；
 * - 最近完成：非运行中、按最后回复时间倒序取前 5 条。
 */
export function buildHomeOverview(
  sessions: GatewaySession[],
  attentions: GatewayAttention[],
  recentLimit = 5,
): HomeOverview {
  const titles = new Map(sessions.map((session) => [session.id, session.title ?? '']))
  const pending = attentions
    .filter(isPendingAttention)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((item) => ({
      id: item.id,
      kind: item.kind,
      sessionId: item.sessionId,
      sessionTitle: sessionTitleOf(item.sessionId, titles),
      title: item.title ?? '',
      detail: item.detail ?? '',
      createdAt: item.createdAt,
    }))
  const running = sessions
    .filter((session) => session.running)
    .sort((a, b) => stampOf(b) - stampOf(a))
    .map((session) => ({
      id: session.id,
      title: session.title || '未命名会话',
      project: session.cwd ?? '',
      cwd: session.cwd ?? '',
      stamp: stampOf(session),
    }))
  const recent = sessions
    .filter((session) => !session.running)
    .sort((a, b) => stampOf(b) - stampOf(a))
    .slice(0, Math.max(0, recentLimit))
    .map((session) => ({
      id: session.id,
      title: session.title || '未命名会话',
      project: session.cwd ?? '',
      cwd: session.cwd ?? '',
      stamp: stampOf(session),
    }))
  return { pending, running, recent }
}
