import { describe, expect, it } from 'vitest'
import { FOLLOW_IDLE_TIMEOUT_MS, followIdleExpired, SseParser } from '@/api/gateway-follow'

describe('SseParser', () => {
  it('拼接跨 chunk 的 SSE 事件', () => {
    const parser = new SseParser()
    expect(parser.push('event: snapshot\ndata: {"cursor":1')).toEqual([])
    const messages = parser.push(',"items":[]}\n\n')
    expect(messages).toEqual([{ event: 'snapshot', data: '{"cursor":1,"items":[]}' }])
  })

  it('支持 CRLF 和一次多个事件', () => {
    const parser = new SseParser()
    const messages = parser.push(
      'retry: 2000\r\n\r\nevent: event\r\ndata: {"type":"event","item":{"kind":"user","text":"hi"}}\r\n\r\nevent: assistant-stream\r\ndata: {"type":"assistant-stream","frame":{"type":"start"}}\r\n\r\n',
    )
    expect(messages).toHaveLength(2)
    expect(messages[0]?.event).toBe('event')
    expect(messages[1]?.event).toBe('assistant-stream')
  })

  it('忽略注释行并合并多行 data', () => {
    const parser = new SseParser()
    const messages = parser.push(': ping\nevent: error\ndata: {"code":"x",\ndata: "message":"boom"}\n\n')
    expect(messages).toEqual([{ event: 'error', data: '{"code":"x",\n"message":"boom"}' }])
  })
})

describe('实时流空闲判定', () => {
  it('超过阈值才算超时，刚收到数据不算', () => {
    const now = 1_000_000
    expect(followIdleExpired(now, now - 1_000)).toBe(false)
    expect(followIdleExpired(now, now - FOLLOW_IDLE_TIMEOUT_MS)).toBe(false)
    expect(followIdleExpired(now, now - FOLLOW_IDLE_TIMEOUT_MS - 1)).toBe(true)
  })

  it('还没建立连接（lastSeenAt=0）时不会误判超时', () => {
    expect(followIdleExpired(1_000_000, 0)).toBe(false)
  })
})
