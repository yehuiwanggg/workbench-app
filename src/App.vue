<script setup lang="ts">
import { onSessionExpired } from '@/api/http'
import { onHide, onLaunch, onShow } from '@dcloudio/uni-app'
import { hydrateSession, useSession } from '@/stores/session'
import { scheduleUpdateCheck } from '@/services/app-update'
import { startAttentionCenter, stopAttentionCenter } from '@/stores/attentions'
import { isAppLockEnabled, LOCK_AFTER_BACKGROUND_MS, lockApp } from '@/services/app-lock'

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
  scheduleUpdateCheck()
})

// 提问/审批归属按 App 前后台切换：前台始终由手机接管并轮询所有会话，
// 退后台才交还桌面；不再随单个会话页面的 onShow/onHide 反复切模式。
onShow(() => {
  if (hiddenAt > 0) {
    const elapsed = Date.now() - hiddenAt
    hiddenAt = 0
    // 短暂切出去（选文件、看通知）不重复上锁，超过阈值才要求重新解锁。
    if (elapsed >= LOCK_AFTER_BACKGROUND_MS && useSession().signedIn && isAppLockEnabled()) lockApp()
  }
  startAttentionCenter()
})

onHide(() => {
  hiddenAt = Date.now()
  stopAttentionCenter()
})
</script>

<style lang="scss">
@use './styles/app.scss';
@use './styles/mobile.scss';
@use './styles/chat.scss';
@use './styles/theme.scss';
</style>
