import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  secureSet: vi.fn(),
  secureGet: vi.fn(),
  secureRemove: vi.fn(),
}))
vi.mock('@/uni_modules/wb-secure-store', () => native)

import { secureStorageGet, secureStorageRemove, secureStorageSet } from '../secure-storage'

const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  native.secureSet.mockReset()
  native.secureGet.mockReset()
  native.secureRemove.mockReset()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
  })
})

describe('secure-storage', () => {
  it('原生安全存储可用时不落明文，并清掉旧明文副本', () => {
    storage.set('token', 'plain-old')
    native.secureSet.mockReturnValue(true)
    secureStorageSet('token', 'secret')
    expect(native.secureSet).toHaveBeenCalledWith('token', 'secret')
    expect(storage.has('token')).toBe(false)

    native.secureGet.mockReturnValue('secret')
    expect(secureStorageGet('token')).toBe('secret')
  })

  it('旧基座没有原生插件时退回普通存储', () => {
    native.secureSet.mockImplementation(() => { throw new Error('module not found') })
    expect(() => secureStorageSet('token', 'secret')).not.toThrow()
    expect(storage.get('token')).toBe('secret')
    native.secureGet.mockImplementation(() => { throw new Error('module not found') })
    expect(secureStorageGet('token')).toBe('secret')
  })

  it('安全存储返回 false 时同样回退，删除时两边都清', () => {
    native.secureSet.mockReturnValue(false)
    secureStorageSet('token', 'secret')
    expect(storage.get('token')).toBe('secret')
    storage.set('token', 'legacy')
    native.secureRemove.mockImplementation(() => {})
    secureStorageRemove('token')
    expect(native.secureRemove).toHaveBeenCalledWith('token')
    expect(storage.has('token')).toBe(false)
  })
})
