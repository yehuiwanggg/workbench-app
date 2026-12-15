import type { GatewayAttention } from '@/api/gateway'

/** 只保留还能处理的项目：已结算/超时的不弹，空问题也不弹。 */
export function isPendingAttention(item: GatewayAttention): boolean {
  if (item === null || typeof item !== 'object' || item.status !== 'pending') return false
  if (item.kind === 'question') return Array.isArray(item.questions) && item.questions.length > 0
  return item.kind === 'approval'
}

/**
 * 当前正在看的会话排最前；其余按创建时间从早到晚，避免早到的审批先超时。
 * 没有任何待处理项匹配 focus 时退回时间顺序。
 */
export function orderPendingAttentions(
  items: GatewayAttention[],
  focusSessionId = '',
): GatewayAttention[] {
  const pending = items
    .filter(isPendingAttention)
    .sort((first, second) => first.createdAt - second.createdAt)
  if (focusSessionId === '') return pending
  const focused = pending.filter((item) => item.sessionId === focusSessionId)
  if (focused.length === 0) return pending
  return [...focused, ...pending.filter((item) => item.sessionId !== focusSessionId)]
}

/** 待处理卡片上的会话名；标题还没拉到时用短 id，不显示空字符串。 */
export function attentionSessionLabel(sessionId: string, title?: string): string {
  const trimmed = (title ?? '').trim()
  if (trimmed !== '') return trimmed
  if (sessionId === '') return '未知会话'
  const short = sessionId.replace(/^session-/, '')
  return `会话 ${short.slice(0, 8)}`
}
