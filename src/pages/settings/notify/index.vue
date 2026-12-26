<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import NotifySettings from '@/components/NotifySettings.vue'
import { syncAppLockState } from '@/services/app-lock'
import { useAppearance } from '@/services/appearance'

const { themeClass, fontClass } = useAppearance()

onShow(() => {
  syncAppLockState()
})
</script>

<template>
  <view class="settings-page" :class="[themeClass, fontClass]">
    <view class="pw-settings-card settings-card">
      <NotifySettings />
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.settings-page {
  min-height: 100vh;
  padding: 24rpx;
  background: var(--bg);
}

.settings-card {
  margin-top: 0;
}
</style>
