import { accountStorageKey } from '@/services/token-store'
import { p256 } from '@noble/curves/p256'
import { numberToBytesBE } from '@noble/curves/utils'
import type { DevicePublicKey } from '@/types/control-plane'
import { secureRandomBytes } from '@/services/secure-random'
import { secureStorageGet, secureStorageSet } from '@/services/secure-storage'

const IDENTITY_KEY = 'workbench.device-identity.v1'

export interface DeviceIdentity {
  publicKey: DevicePublicKey
  /** 私钥暂存于应用本地存储；M2 接原生 Keystore 后改为不可导出密钥。 */
  privateKey: string
}


function toBase64Url(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1] ?? 0
    const c = bytes[i + 2] ?? 0
    result += alphabet[a >> 2]
    result += alphabet[((a & 0x03) << 4) | (b >> 4)]
    result += i + 1 < bytes.length ? alphabet[((b & 0x0f) << 2) | (c >> 6)] : ''
    result += i + 2 < bytes.length ? alphabet[c & 0x3f] : ''
  }
  return result
}

export function loadOrCreateDeviceIdentity(): DeviceIdentity {
  const storageKey = accountStorageKey(IDENTITY_KEY)
  const cached = readIdentity(storageKey)
  if (cached) return cached

  // 不能用 p256.utils.randomPrivateKey()：uni-app App 运行时没有 Web Crypto 会直接抛错。
  // 先取 32 字节安全随机数交给 noble 归一到曲线阶内，再转回标准 32 字节私钥。
  const scalar = p256.utils.normPrivateKeyToScalar(secureRandomBytes(32))
  const privateKey = numberToBytesBE(scalar, 32)
  const uncompressed = p256.getPublicKey(privateKey, false)
  const identity: DeviceIdentity = {
    privateKey: toBase64Url(privateKey),
    publicKey: {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(uncompressed.slice(1, 33)),
      y: toBase64Url(uncompressed.slice(33, 65)),
    },
  }
  secureStorageSet(storageKey, JSON.stringify(identity))
  return identity
}

function readIdentity(storageKey: string): DeviceIdentity | null {
  const raw = secureStorageGet(storageKey)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<DeviceIdentity> | null
      if (parsed && parsed.publicKey && typeof parsed.privateKey === 'string' && parsed.privateKey !== '') {
        return parsed as DeviceIdentity
      }
    } catch {
      // 密文损坏时继续尝试旧版明文对象。
    }
  }
  try {
    const legacy = uni.getStorageSync(storageKey) as DeviceIdentity | '' | null
    if (legacy && typeof legacy === 'object' && legacy.publicKey && typeof legacy.privateKey === 'string') {
      secureStorageSet(storageKey, JSON.stringify(legacy))
      return legacy
    }
  } catch {
    // 没有旧数据
  }
  return null
}

export function detectDeviceName(): string {
  try {
    const info = uni.getSystemInfoSync()
    const brand = info.deviceBrand?.trim()
    const model = info.deviceModel?.trim()
    const name = [brand, model].filter(Boolean).join(' ')
    return name || '我的手机'
  } catch {
    return '我的手机'
  }
}
