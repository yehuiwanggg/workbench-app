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
import { clearAccountDrafts } from '@/utils/draft-cache'
import { resetTaskWatcher } from '@/stores/task-watcher'
import { resetTaskFeed } from '@/stores/task-feed'
import { unregisterPushDevice } from '@/services/push'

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
  hydrateSession()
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
  // 本地草稿可能包含未发出的聊天内容，退出/切换账号前先清掉。
  clearAccountDrafts()
  resetTaskWatcher()
  resetTaskFeed()
  // 先让请求同步拿到当前 token，再清本地登录态。
  void unregisterPushDevice()
  clearAuth()
  hydrateSession()
  if (refreshToken) {
    // 本地立即退出，网络不可用也不阻塞页面切换。
    void authApi.logout(refreshToken).catch(() => {})
  }
}
