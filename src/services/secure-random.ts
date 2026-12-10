/**
 * 跨端安全随机字节来源。
 *
 * 为什么需要这一层：设备身份用 P-256 私钥证明“同一台手机”，私钥强度取决于随机源。
 * H5/桌面浏览器有 Web Crypto（crypto.getRandomValues），但 uni-app 的 App（V8）运行时
 * 没有 Web Crypto，@noble/curves 直接调用会抛 `crypto.getRandomValues must be defined`；
 * 因此 App 端改走 Java SecureRandom（通过 plus.android 反射调用）。
 *
 * 安全约束：拿不到密码学安全随机源时必须显式报错，绝不退化到 Math.random——
 * 弱随机私钥可被离线穷举，等于设备身份形同虚设。
 */

interface AndroidSecureRandom {
  nextInt(bound: number): number
}

interface PlusAndroid {
  importClass(name: string): new () => AndroidSecureRandom
}

function webRandomBytes(length: number): Uint8Array | null {
  const webCrypto = (globalThis as { crypto?: Crypto }).crypto
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') return null
  const bytes = new Uint8Array(length)
  webCrypto.getRandomValues(bytes)
  return bytes
}

function appRandomBytes(length: number): Uint8Array | null {
  const plusApi = (globalThis as { plus?: { android?: PlusAndroid } }).plus
  if (!plusApi?.android) return null
  try {
    const SecureRandom = plusApi.android.importClass('java.security.SecureRandom')
    const source = new SecureRandom()
    const bytes = new Uint8Array(length)
    let filled = 0
    // Java SecureRandom.nextInt(bound) 每次给出 24 位随机整数（bound = 2^24），
    // 逐次填满所需字节；调用次数与 key 长度成正比，32 字节约 11 次桥调用。
    while (filled < length) {
      const value = source.nextInt(0x1000000)
      if (!Number.isInteger(value) || value < 0) return null
      bytes[filled++] = (value >>> 16) & 0xff
      if (filled < length) bytes[filled++] = (value >>> 8) & 0xff
      if (filled < length) bytes[filled++] = value & 0xff
    }
    return bytes
  } catch {
    return null
  }
}

export function secureRandomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) {
    throw new Error('secureRandomBytes: length 必须为正整数')
  }
  const bytes = webRandomBytes(length) ?? appRandomBytes(length)
  if (!bytes) {
    throw new Error('设备安全随机源不可用：当前运行环境既没有 Web Crypto，也没有可用的 Java SecureRandom')
  }
  return bytes
}