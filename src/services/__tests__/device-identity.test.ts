import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    getSystemInfoSync: () => ({ deviceBrand: 'Xiaomi', deviceModel: '14' }),
  })
})

describe('设备身份', () => {
  it('首次生成 P-256 公钥，之后复用同一身份', async () => {
    const { loadOrCreateDeviceIdentity } = await import('../device-identity')
    const first = loadOrCreateDeviceIdentity()
    const second = loadOrCreateDeviceIdentity()

    expect(first.publicKey).toMatchObject({ kty: 'EC', crv: 'P-256' })
    expect(first.publicKey.x).toHaveLength(43)
    expect(first.publicKey.y).toHaveLength(43)
    expect(first.privateKey.length).toBeGreaterThan(40)
    expect(second).toEqual(first)
  })

  it('设备名由品牌和型号组成', async () => {
    const { detectDeviceName } = await import('../device-identity')
    expect(detectDeviceName()).toBe('Xiaomi 14')
  })
})
