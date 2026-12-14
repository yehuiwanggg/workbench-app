import { describe, expect, it, vi } from 'vitest'
import { parseHttpUrl } from '@/utils/http-url'

describe('parseHttpUrl', () => {
  it('解析协议和主机（端口、大小写、路径、查询串）', () => {
    expect(parseHttpUrl('http://101.201.113.76:8792/remote-gateway')).toEqual({
      protocol: 'http',
      hostname: '101.201.113.76',
    })
    expect(parseHttpUrl('HTTPS://Example.COM/path?x=1')).toEqual({ protocol: 'https', hostname: 'example.com' })
    expect(parseHttpUrl('http://127.0.0.1:8799/')).toEqual({ protocol: 'http', hostname: '127.0.0.1' })
    expect(parseHttpUrl('  http://192.168.1.20:8791  ')).toEqual({ protocol: 'http', hostname: '192.168.1.20' })
  })

  it('不是 http(s) 或没有主机时返回 null', () => {
    expect(parseHttpUrl('ftp://a.b/c')).toBeNull()
    expect(parseHttpUrl('101.201.113.76:8790')).toBeNull()
    expect(parseHttpUrl('http://')).toBeNull()
    expect(parseHttpUrl('')).toBeNull()
  })

  it('不依赖全局 URL（App-Plus 运行时没有 URL）', () => {
    vi.stubGlobal('URL', undefined)
    try {
      expect(parseHttpUrl('http://101.201.113.76:8792/x')?.hostname).toBe('101.201.113.76')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})