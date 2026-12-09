import type { Account } from '@/types/control-plane'

const SESSION_KEY = 'workbench.session.v1'
const SERVER_KEY = 'workbench.server.v1'
const GATEWAY_KEY = 'workbench.gateway.v1'
const GATEWAY_TOKEN_KEY = 'workbench.gateway-token.v1'

export interface StoredSession {
  serverUrl: string
  account: Account | null
  accessToken: string
  refreshToken: string
}

const defaultServerUrl =
  (import.meta.env.VITE_CONTROL_PLANE_URL as string | undefined) ?? 'http://127.0.0.1:8790'
const defaultGatewayUrl =
  (import.meta.env.VITE_GATEWAY_URL as string | undefined) ?? 'http://127.0.0.1:8791'

function read<T>(key: string): T | null {
  try {
    const value = uni.getStorageSync(key)
    return value ? (value as T) : null
  } catch {
    return null
  }
}

let session: StoredSession = read<StoredSession>(SESSION_KEY) ?? {
  serverUrl: read<string>(SERVER_KEY) ?? defaultServerUrl,
  account: null,
  accessToken: '',
  refreshToken: '',
}

export function getSession(): StoredSession {
  return session
}

export function getServerUrl(): string {
  return session.serverUrl
}

export function saveServerUrl(serverUrl: string): void {
  session.serverUrl = serverUrl
  uni.setStorageSync(SERVER_KEY, serverUrl)
}

export function getGatewayUrl(): string {
  return read<string>(GATEWAY_KEY) ?? defaultGatewayUrl
}

export function saveGatewayUrl(gatewayUrl: string): void {
  uni.setStorageSync(GATEWAY_KEY, gatewayUrl)
}

export function getGatewayToken(): string {
  return read<string>(GATEWAY_TOKEN_KEY) ?? ''
}

export function saveGatewayToken(token: string): void {
  const next = token.trim()
  if (next === '') uni.removeStorageSync(GATEWAY_TOKEN_KEY)
  else uni.setStorageSync(GATEWAY_TOKEN_KEY, next)
}

export function saveAuth(payload: {
  account: Account
  accessToken: string
  refreshToken: string
}): void {
  session = { ...session, ...payload }
  uni.setStorageSync(SESSION_KEY, session)
}

export function clearAuth(): void {
  session = { ...session, account: null, accessToken: '', refreshToken: '' }
  uni.removeStorageSync(SESSION_KEY)
}

export function isSignedIn(): boolean {
  return Boolean(session.accessToken && session.refreshToken)
}
