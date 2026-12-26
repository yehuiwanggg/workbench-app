import type { Account } from '@/types/control-plane'
import { parseHttpUrl } from '@/utils/http-url'
import { secureStorageGet, secureStorageRemove, secureStorageSet } from '@/services/secure-storage'

const SESSION_KEY = 'workbench.session.v1'
const SERVER_KEY = 'workbench.server.v1'
// 只用于本地 H5 调试；生产必须由 VITE_CONTROL_PLANE_URL 注入。
// 不能把公网 IP 写进代码兜底：换部署/换域名时旧地址仍会把用户带到错误服务器。
// 生产构建若漏配 env，宁可留空让登录页明确报错，也不能默认指到手机自身的 127.0.0.1。
const DEV_SERVER_URL = import.meta.env.DEV ? 'http://127.0.0.1:8799' : ''

export interface StoredSession {
  serverUrl: string
  account: Account | null
  accessToken: string
  refreshToken: string
}

const defaultServerUrl =
  (import.meta.env.VITE_CONTROL_PLANE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  DEV_SERVER_URL

/**
 * 旧版本允许在登录页手填服务器。开发机残留的 127.0.0.1/localhost 在手机上指向手机自身，
 * 会导致 request:fail；这类本地地址统一回退到内置控制面，其他自定义地址继续保留。
 */
function normalizeServerUrl(value: string | null | undefined): string {
  const url = value?.trim().replace(/\/+$/, '') ?? ''
  if (!url) return defaultServerUrl
  // 不能用 new URL：App-Plus 运行时没有全局 URL（见 utils/http-url.ts）。
  const parsed = parseHttpUrl(url)
  if (!parsed) return defaultServerUrl
  if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
    return defaultServerUrl
  }
  return url
}

function read<T>(key: string): T | null {
  try {
    const value = uni.getStorageSync(key)
    return value ? (value as T) : null
  } catch {
    return null
  }
}

function saveStoredSession(value: StoredSession): void {
  secureStorageSet(SESSION_KEY, JSON.stringify(value))
}

/** 读登录态：新版本在安全存储里；旧版本明文对象读出来后迁移到安全存储并清掉旧键。 */
function readStoredSession(): StoredSession | null {
  const raw = secureStorageGet(SESSION_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoredSession> | null
      if (parsed && typeof parsed === 'object' && typeof parsed.accessToken === 'string') {
        return parsed as StoredSession
      }
    } catch {
      // 密文损坏或旧格式：按未登录处理，下面再尝试旧明文对象。
    }
  }
  const legacy = read<StoredSession>(SESSION_KEY)
  if (legacy && typeof legacy === 'object' && typeof legacy.accessToken === 'string') {
    saveStoredSession(legacy)
    return legacy
  }
  return null
}

const storedSession = readStoredSession()
let session: StoredSession = storedSession
  ? { ...storedSession, serverUrl: normalizeServerUrl(storedSession.serverUrl) }
  : {
      serverUrl: normalizeServerUrl(read<string>(SERVER_KEY)),
      account: null,
      accessToken: '',
      refreshToken: '',
    }

// 登录/退出时递增。进行中的请求不能把旧账号的结果写进新账号。
let generation = 0

export function sessionGeneration(): number {
  return generation
}

export function accountStorageKey(key: string): string {
  const owner = session.account?.id
  return owner
    ? `${key}:${encodeURIComponent(session.serverUrl)}:${encodeURIComponent(owner)}`
    : `${key}:signed-out`
}

export function getSession(): StoredSession {
  return session
}

export function getServerUrl(): string {
  return session.serverUrl
}

export function saveServerUrl(serverUrl: string): void {
  const normalized = normalizeServerUrl(serverUrl)
  if (normalized !== session.serverUrl) {
    clearAuth()
    session.serverUrl = normalized
  }
  uni.setStorageSync(SERVER_KEY, normalized)
}


export function saveAuth(payload: {
  account: Account
  accessToken: string
  refreshToken: string
}): void {
  if (payload.account.id !== session.account?.id) generation++
  session = { ...session, ...payload }
  saveStoredSession(session)
}

export function clearAuth(): void {
  generation++
  session = { ...session, account: null, accessToken: '', refreshToken: '' }
  secureStorageRemove(SESSION_KEY)
  try {
    uni.removeStorageSync(SESSION_KEY)
  } catch {
    // 旧版本留下的明文键一并清掉。
  }
}

export function isSignedIn(): boolean {
  return Boolean(session.accessToken && session.refreshToken)
}
