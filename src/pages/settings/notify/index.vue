<script setup lang="ts">
import NotifySettings from '@/components/NotifySettings.vue'
import { useAppearance } from '@/services/appearance'

const { themeClass, fontClass } = useAppearance()
</script>

<template>
  <view class="settings-page" :class="[themeClass, fontClass]">
    <view class="pw-settings-card settings-card">
      <NotifySettings />
    </view>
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
