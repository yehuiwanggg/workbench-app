<script setup lang="ts">
import { onSessionExpired } from '@/api/http'
import { onHide, onLaunch, onShow } from '@dcloudio/uni-app'
import { hydrateSession, useSession } from '@/stores/session'
import { checkForUpdateOnForeground, scheduleUpdateCheck } from '@/services/app-update'
import { startAttentionCenter, stopAttentionCenter } from '@/stores/attentions'
import { isAppLockEnabled, LOCK_AFTER_BACKGROUND_MS, lockApp } from '@/services/app-lock'
import { resetTaskWatcher, startTaskWatcher, stopTaskWatcher } from '@/stores/task-watcher'
import { startTaskFeed, stopTaskFeed } from '@/stores/task-feed'
import { listenPushClicks, registerPushDevice } from '@/services/push'
import { currentBinding, listBindings, setCurrentBinding } from '@/services/bindings'
import { resetConnectionCache } from '@/services/connection-status'
import { pushSessionId, pushWorkbenchId } from '@/utils/push'

let hiddenAt = 0

// pages.json 的第一页是 Shell；已登录时直接进 Shell，不能再 reLaunch 一次，
// 否则首屏会整页重建并重复拉取数据。未登录时才需要从这里切到登录页。
onLaunch(() => {
  onSessionExpired(() => {
    hydrateSession()
    uni.reLaunch({ url: '/pages/login/index' })
  })
  hydrateSession()
  if (!useSession().signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
  }
  // 应用锁开启时，冷启动先进入锁定态，解锁前不能看到会话内容。
  if (useSession().signedIn && isAppLockEnabled()) lockApp()
  registerNotificationClick()
  registerSystemPushClick()
  if (useSession().signedIn) void registerPushDevice()
  scheduleUpdateCheck()
})

/** 点击系统推送：切到对应工作台并打开会话；没有工作台信息时只打开会话。 */
function registerSystemPushClick(): void {
  listenPushClicks((payload) => {
    const sessionId = pushSessionId(payload)
    if (sessionId === '') return
    const workbenchId = pushWorkbenchId(payload)
    if (workbenchId !== '' && currentBinding()?.id !== workbenchId
      && listBindings().some((binding) => binding.id === workbenchId)) {
      setCurrentBinding(workbenchId)
      resetConnectionCache()
    }
    uni.navigateTo({
      url: `/pages/session/index?id=${encodeURIComponent(sessionId)}`,
      fail: () => uni.reLaunch({ url: '/pages/shell/index?tab=sessions' }),
    })
  })
}

function parsePushPayload(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'object') return raw as Record<string, unknown>
  if (typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : null
  } catch {
    return null
  }
}

/** 点击本地通知：带着会话 id 时直接打开对应会话，失败则回到会话列表。 */
function registerNotificationClick(): void {
  const runtime = (globalThis as {
    plus?: { push?: { addEventListener?: (event: string, handler: (msg: { payload?: unknown }) => void) => void } }
  }).plus
  const handler = (message: { payload?: unknown }): void => {
    const payload = parsePushPayload(message?.payload)
    const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
    if (sessionId === '') return
    uni.navigateTo({
      url: `/pages/session/index?id=${encodeURIComponent(sessionId)}`,
      fail: () => uni.reLaunch({ url: '/pages/shell/index?tab=sessions' }),
    })
  }
  try {
    runtime?.push?.addEventListener?.('click', handler)
  } catch {
    // 没有推送运行时时忽略。
  }
}

// 提问/审批归属按 App 前后台切换：前台始终由手机接管并轮询所有会话，
// 退后台才交还桌面；不再随单个会话页面的 onShow/onHide 反复切模式。
onShow(() => {
  if (hiddenAt > 0) {
    const elapsed = Date.now() - hiddenAt
    hiddenAt = 0
    // 短暂切出去（选文件、看通知）不重复上锁，超过阈值才要求重新解锁。
    if (elapsed >= LOCK_AFTER_BACKGROUND_MS && useSession().signedIn && isAppLockEnabled()) lockApp()
    checkForUpdateOnForeground()
  }
  startAttentionCenter()
  if (useSession().signedIn) {
    startTaskWatcher()
    startTaskFeed()
    void registerPushDevice()
  }
})

onHide(() => {
  hiddenAt = Date.now()
  stopAttentionCenter()
  stopTaskWatcher()
  stopTaskFeed()
})
</script>

<style lang="scss">
@use './styles/app.scss';
@use './styles/mobile.scss';
@use './styles/chat.scss';
@use './styles/theme.scss';
@use './styles/responsive.scss';
</style>
