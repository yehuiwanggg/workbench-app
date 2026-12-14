<script setup lang="ts">
import { onSessionExpired } from '@/api/http'
import { onLaunch } from '@dcloudio/uni-app'
import { hydrateSession, useSession } from '@/stores/session'
import { scheduleUpdateCheck } from '@/services/app-update'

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
  scheduleUpdateCheck()
})
</script>

<style lang="scss">
@use './styles/app.scss';
@use './styles/mobile.scss';
@use './styles/chat.scss';
</style>
