import { computed, ref } from 'vue'
import { bytesToHex } from '@noble/hashes/utils'
import { secureRandomBytes } from '@/services/secure-random'
import { secureStorageGet, secureStorageRemove, secureStorageSet } from '@/services/secure-storage'
import { hashPin, isValidPin, verifyPin } from '@/utils/app-lock'

const STORAGE_KEY = 'workbench.applock.v1'
/** 锁定态需要跨页面共享（App 端各页面是独立 webview），用本机标记持久化。 */
const LOCK_FLAG_KEY = 'workbench.applock.locked.v1'

export interface AppLockSettings {
  enabled: boolean
  /** hex(sha256(salt:pin))；不保存明文 PIN。 */
  pinHash: string
  salt: string
  biometric: boolean
}

/** 退到后台超过这么久才要求重新解锁：短暂切出去看通知/选文件不应反复上锁。 */
export const LOCK_AFTER_BACKGROUND_MS = 30_000

function normalizeAppLock(raw: unknown): AppLockSettings | null {
  if (raw === null || typeof raw !== 'object') return null
  const value = raw as Partial<AppLockSettings>
  if (value.enabled !== true || typeof value.pinHash !== 'string' || typeof value.salt !== 'string') return null
  if (value.pinHash === '' || value.salt === '') return null
  return { enabled: true, pinHash: value.pinHash, salt: value.salt, biometric: value.biometric === true }
}

export function loadAppLock(): AppLockSettings | null {
  const raw = secureStorageGet(STORAGE_KEY)
  if (!raw) return null
  try {
    return normalizeAppLock(JSON.parse(raw))
  } catch {
    return null
  }
}

function persist(settings: AppLockSettings | null): void {
  if (settings === null) {
    secureStorageRemove(STORAGE_KEY)
    return
  }
  secureStorageSet(STORAGE_KEY, JSON.stringify(settings))
}

const settingsState = ref<AppLockSettings | null>(loadAppLock())
const lockedState = ref(false)

export function isAppLockEnabled(): boolean {
  return settingsState.value?.enabled === true
}

export function appLockSettings(): AppLockSettings | null {
  return settingsState.value
}

export function enableAppLock(pin: string, biometric = false): AppLockSettings {
  if (!isValidPin(pin)) throw new Error('应用锁密码需要 4-6 位数字')
  const salt = bytesToHex(secureRandomBytes(16))
  const settings: AppLockSettings = {
    enabled: true,
    pinHash: hashPin(pin, salt),
    salt,
    biometric,
  }
  persist(settings)
  settingsState.value = settings
  return settings
}

export function disableAppLock(): void {
  persist(null)
  settingsState.value = null
  lockedState.value = false
}

export function verifyAppLockPin(pin: string): boolean {
  const settings = settingsState.value
  if (settings === null) return true
  return verifyPin(pin, settings.salt, settings.pinHash)
}

export function setAppLockBiometric(enabled: boolean): void {
  const settings = settingsState.value
  if (settings === null) return
  const next = { ...settings, biometric: enabled }
  persist(next)
  settingsState.value = next
}

/** 进入锁定态（应用启动或后台超时返回时调用）。 */
export function lockApp(): void {
  if (!isAppLockEnabled()) return
  lockedState.value = true
  try {
    if (typeof uni !== 'undefined') uni.setStorageSync(LOCK_FLAG_KEY, Date.now())
  } catch {
    // 写失败时当前页面仍然处于锁定态。
  }
}

export function unlockApp(): void {
  lockedState.value = false
  try {
    if (typeof uni !== 'undefined') uni.removeStorageSync(LOCK_FLAG_KEY)
  } catch {
    // 忽略
  }
}

export function isAppLocked(): boolean {
  return lockedState.value
}

/** 页面 onShow 时从本机标记同步锁定态：应用锁开启且上次未解锁时显示遮罩。 */
export function syncAppLockState(): void {
  if (!isAppLockEnabled()) {
    lockedState.value = false
    return
  }
  try {
    const flag = typeof uni !== 'undefined' ? uni.getStorageSync(LOCK_FLAG_KEY) : ''
    lockedState.value = flag !== '' && flag !== null && flag !== undefined && flag !== false
  } catch {
    lockedState.value = false
  }
}

/** 指纹/面容是否可用：没有指纹模块或没录入时返回 false，只走 PIN。 */
export function biometricAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (typeof uni === 'undefined'
        || typeof uni.checkIsSupportSoterAuthentication !== 'function'
        || typeof uni.checkIsSoterEnrolledInDevice !== 'function') {
        resolve(false)
        return
      }
      uni.checkIsSupportSoterAuthentication({
        success: (result) => {
          const support = (result as { supportMode?: string[] }).supportMode ?? []
          if (!Array.isArray(support) || !support.includes('fingerprint')) {
            resolve(false)
            return
          }
          uni.checkIsSoterEnrolledInDevice({
            checkAuthMode: 'fingerPrint',
            success: (enrolled) => resolve((enrolled as { isEnrolled?: boolean }).isEnrolled === true),
            fail: () => resolve(false),
          })
        },
        fail: () => resolve(false),
      })
    } catch {
      resolve(false)
    }
  })
}

export function verifyBiometric(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (typeof uni === 'undefined' || typeof uni.startSoterAuthentication !== 'function') {
        resolve(false)
        return
      }
      uni.startSoterAuthentication({
        requestAuthModes: ['fingerPrint'],
        challenge: 'workbench-unlock',
        authContent: '解锁 Workbench',
        success: (result) => {
          const authResult = (result as { authResult?: string }).authResult
          resolve(authResult === undefined || authResult === '0')
        },
        fail: () => resolve(false),
      })
    } catch {
      resolve(false)
    }
  })
}

export function useAppLock() {
  return {
    locked: computed(() => lockedState.value),
    settings: computed(() => settingsState.value),
    enable: enableAppLock,
    disable: disableAppLock,
    verifyPin: verifyAppLockPin,
    setBiometric: setAppLockBiometric,
    biometricAvailable,
    verifyBiometric,
    lockNow: lockApp,
    unlock: unlockApp,
  }
}
