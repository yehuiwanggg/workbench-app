import { describe, expect, it, vi } from 'vitest'
import { hasNativePushModule, parsePushPayload, pushSessionId, pushWorkbenchId } from '@/utils/push'

describe('push payload parsing', () => {
  it('没有原生 push 模块时不认为支持推送', () => {
    expect(hasNativePushModule()).toBe(false)
    vi.stubGlobal('plus', { push: {} })
    expect(hasNativePushModule()).toBe(true)
    vi.unstubAllGlobals()
  })

  it('兼容对象、JSON 字符串与 data.payload 嵌套', () => {
    expect(parsePushPayload({ sessionId: 's1', workbenchId: 'wb1' })).toEqual({ sessionId: 's1', workbenchId: 'wb1' })
    expect(parsePushPayload('{"sessionId":"s2"}')).toEqual({ sessionId: 's2' })
    expect(parsePushPayload({ payload: '{"sessionId":"s3"}' })).toEqual({ sessionId: 's3' })
    expect(parsePushPayload({ payload: { sessionId: 's4' } })).toEqual({ sessionId: 's4' })
  })

  it('坏数据返回 null', () => {
    expect(parsePushPayload(null)).toBeNull()
    expect(parsePushPayload('not json')).toBeNull()
    expect(parsePushPayload(['a'])).toBeNull()
    expect(parsePushPayload({ payload: 'bad' })).toBeNull()
  })

  it('提取会话与工作台 id', () => {
    const payload = { sessionId: 's1', workbenchId: 'wb1' }
    expect(pushSessionId(payload)).toBe('s1')
    expect(pushWorkbenchId(payload)).toBe('wb1')
    expect(pushSessionId(null)).toBe('')
    expect(pushWorkbenchId({})).toBe('')
  })
})
