import { describe, expect, it } from 'vitest'
import { GatewayError } from '@/api/gateway'
import { isSessionMissingError } from '../session-error'

describe('isSessionMissingError', () => {
  it('桥返回 404 + 会话不存在文案时判为会话失效', () => {
    const error = new GatewayError(404, { code: 'not_found', message: '会话不存在或不可用：s1' })
    expect(isSessionMissingError(error)).toBe(true)
  })

  it('支持显式 session/not-found 错误码', () => {
    expect(isSessionMissingError(new GatewayError(404, { code: 'session/not-found', message: 'gone' }))).toBe(true)
  })

  it('旧网关缺少路由的 404 不能误判为会话失效', () => {
    const error = new GatewayError(404, { code: 'not_found', message: '未知路径：GET /sessions/s1/state' })
    expect(isSessionMissingError(error)).toBe(false)
  })

  it('非 404 错误不判为会话失效', () => {
    expect(isSessionMissingError(new GatewayError(500, { code: 'not_found', message: '会话不存在' }))).toBe(false)
    expect(isSessionMissingError(new GatewayError(0, { code: 'gateway_unreachable', message: '会话不存在' }))).toBe(false)
    expect(isSessionMissingError(new Error('会话不存在'))).toBe(false)
  })
})
