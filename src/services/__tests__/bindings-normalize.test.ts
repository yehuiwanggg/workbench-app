import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * App-Plus 的 JS 运行时没有全局 URL。0.1.19 在地址规范化里用了 new URL，
 * 手机上绑定工作台直接抛错（界面显示“这台工作台没有上报网关地址”）。
 * 这里把 URL 摘掉，确保规范化逻辑不再依赖浏览器环境。
 */
function createUni(serverUrl: string) {
  const store = new Map<string, unknown>([['workbench.server.v1', serverUrl]])
  return {
    getStorageSync: (key: string) => store.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => void store.set(key, value),
    removeStorageSync: (key: string) => void store.delete(key),
  }
}

describe('网关地址规范化（App-Plus 运行时）', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('没有全局 URL 时也能识别同主机的公网网关', async () => {
    vi.stubGlobal('uni', createUni('http://101.201.113.76:8790'))
    vi.stubGlobal('URL', undefined)
    vi.resetModules()
    const { normalizeGatewayUrl } = await import('@/services/bindings')
    expect(normalizeGatewayUrl('http://101.201.113.76:8792/remote-gateway')).toBe(
      'http://101.201.113.76:8792/remote-gateway',
    )
  })

  it('仍然拒绝其他公网主机的明文 HTTP 地址，局域网地址照常放行', async () => {
    vi.stubGlobal('uni', createUni('http://101.201.113.76:8790'))
    vi.stubGlobal('URL', undefined)
    vi.resetModules()
    const { normalizeGatewayUrl } = await import('@/services/bindings')
    expect(normalizeGatewayUrl('http://evil.example.com/remote-gateway')).toBe('')
    expect(normalizeGatewayUrl('http://192.168.1.20:8791')).toBe('http://192.168.1.20:8791/remote-gateway')
  })
})