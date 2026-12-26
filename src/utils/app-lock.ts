import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'

export const MIN_PIN_LENGTH = 4
export const MAX_PIN_LENGTH = 6

export function normalizePin(pin: string): string {
  return pin.replace(/\D/g, '').slice(0, MAX_PIN_LENGTH)
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin)
}

/** 只存加盐哈希，不存明文 PIN；盐用安全随机数生成。 */
export function hashPin(pin: string, salt: string): string {
  return bytesToHex(sha256(`${salt}:${pin}`))
}

export function verifyPin(pin: string, salt: string, expectedHash: string): boolean {
  if (!isValidPin(pin) || salt === '' || expectedHash === '') return false
  return hashPin(pin, salt) === expectedHash
}
