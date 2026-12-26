// #ifdef APP-PLUS
import { secureGet, secureRemove, secureSet } from '@/uni_modules/wb-secure-store'
// #endif

/**
 * 敏感值存储：新版本 APK 走 Android Keystore 加密存储；
 * 旧基座（没有原生插件）或 H5 自动退回 uni 普通存储，保证功能不因升级中断。
 */
/** 返回 true 表示已写入系统安全存储；false 表示退回普通存储。 */
export function secureStorageSet(key: string, value: string): boolean {
  // #ifdef APP-PLUS
  try {
    if (secureSet(key, value)) {
      // 迁移后清掉旧的明文副本，避免同一份令牌留两处。
      try {
        uni.removeStorageSync(key)
      } catch {
        // 忽略清理失败
      }
      return true
    }
  } catch {
    // 旧版基座没有安全存储插件，退回普通存储。
  }
  // #endif
  try {
    uni.setStorageSync(key, value)
  } catch {
    // 存储写失败只影响下次启动恢复。
  }
  return false
}

export function secureStorageGet(key: string): string | null {
  // #ifdef APP-PLUS
  try {
    const value = secureGet(key)
    if (typeof value === 'string' && value !== '') return value
  } catch {
    // 旧版基座或密钥失效：继续尝试普通存储。
  }
  // #endif
  try {
    const value = uni.getStorageSync(key)
    return typeof value === 'string' && value !== '' ? value : null
  } catch {
    return null
  }
}

export function secureStorageRemove(key: string): void {
  // #ifdef APP-PLUS
  try {
    secureRemove(key)
  } catch {
    // 忽略原生清理失败
  }
  // #endif
  try {
    uni.removeStorageSync(key)
  } catch {
    // 忽略
  }
}
