import { reactive } from 'vue'
import type { Account } from '@/types/control-plane'
import * as authApi from '@/api/auth'
import {
  clearAuth,
  getSession,
  getServerUrl,
  isSignedIn,
  saveAuth,
  saveServerUrl,
} from '@/services/token-store'

interface SessionState {
  signedIn: boolean
  account: Account | null
  serverUrl: string
}

const state = reactive<SessionState>({
  signedIn: isSignedIn(),
  account: getSession().account,
  serverUrl: getServerUrl(),
})

export function useSession(): SessionState {
  return state
}

export function hydrateSession(): void {
  const session = getSession()
  state.account = session.account
  state.serverUrl = session.serverUrl
  state.signedIn = isSignedIn()
}

export function setServerUrl(serverUrl: string): void {
  const normalized = serverUrl.trim().replace(/\/+$/, '')
  saveServerUrl(normalized)
  state.serverUrl = normalized
}

export async function signIn(username: string, password: string, deviceLabel: string): Promise<void> {
  const payload = await authApi.login(username.trim(), password, deviceLabel)
  saveAuth({
    account: payload.user,
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
  })
  state.account = payload.user
  state.signedIn = true
}

export async function signUp(input: {
  username: string
  password: string
  displayName: string
  deviceLabel: string
}): Promise<void> {
  const payload = await authApi.register(
    input.username.trim(),
    input.password,
    input.displayName.trim(),
    input.deviceLabel,
  )
  saveAuth({
    account: payload.user,
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
  })
  state.account = payload.user
  state.signedIn = true
}

export async function signOut(): Promise<void> {
  const { refreshToken } = getSession()
  try {
    if (refreshToken) await authApi.logout(refreshToken)
  } finally {
    clearAuth()
    state.account = null
    state.signedIn = false
  }
}
