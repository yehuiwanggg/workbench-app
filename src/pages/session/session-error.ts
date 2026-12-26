import { GatewayError } from '@/api/gateway'

/**
 * 桌面端归档/删除会话后，桥会把会话相关路由统一返回 404 + not_found
 * （消息形如「会话不存在或不可用」）。旧版网关没有某条路由时也会 404，
 * 所以必须同时看错误码和文案，不能把所有 404 都当成会话失效。
 */
export function isSessionMissingError(cause: unknown): boolean {
  if (!(cause instanceof GatewayError)) return false
  if (cause.statusCode !== 404) return false
  if (cause.code === 'session/not-found' || cause.code === 'session_not_found') return true
  return /会话不存在|会话已.*(归档|删除)|session.*not.?found|unknown session/i.test(cause.message)
}
