import { describe, expect, it } from 'vitest'
import { hashPin, isValidPin, normalizePin, verifyPin } from '@/utils/app-lock'

describe('app-lock', () => {
  it('PIN 只保留数字并限制 4-6 位', () => {
    expect(normalizePin('12a34567')).toBe('123456')
    expect(isValidPin('123')).toBe(false)
    expect(isValidPin('1234')).toBe(true)
    expect(isValidPin('123456')).toBe(true)
    expect(isValidPin('1234567')).toBe(false)
    expect(isValidPin('12a4')).toBe(false)
  })

  it('加盐哈希校验正确密码，拒绝错误密码', () => {
    const hash = hashPin('123456', 'salt-a')
    expect(hash).not.toBe(hashPin('123456', 'salt-b'))
    expect(verifyPin('123456', 'salt-a', hash)).toBe(true)
    expect(verifyPin('654321', 'salt-a', hash)).toBe(false)
    expect(verifyPin('123', 'salt-a', hash)).toBe(false)
    expect(verifyPin('123456', '', hash)).toBe(false)
  })
})
