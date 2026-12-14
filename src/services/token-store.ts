import type { Account } from '@/types/control-plane'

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
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return defaultServerUrl
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      return defaultServerUrl
    }
  } catch {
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

const storedSession = read<StoredSession>(SESSION_KEY)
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
  uni.setStorageSync(SESSION_KEY, session)
}

export function clearAuth(): void {
  generation++
  session = { ...session, account: null, accessToken: '', refreshToken: '' }
  uni.removeStorageSync(SESSION_KEY)
}

export function isSignedIn(): boolean {
  return Boolean(session.accessToken && session.refreshToken)
}
