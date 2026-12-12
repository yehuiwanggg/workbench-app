<script setup lang="ts">
import AppIcon from './AppIcon.vue'
</script>

<template>
  <!-- #ifdef H5 -->
  <view class="pw-statusbar" aria-hidden="true">
    <text class="pw-status-time">9:41</text>
    <view class="pw-status-icons">
      <AppIcon name="signal" :size="15" :stroke-width="2" tone="ink" />
      <AppIcon name="wifi" :size="15" :stroke-width="2" tone="ink" />
      <AppIcon name="battery" :size="15" :stroke-width="2" tone="ink" />
    </view>
  </view>
  <!-- #endif -->
  <!-- #ifndef H5 -->
  <view class="pw-status-spacer" />
  <!-- #endif -->
</template>

<style scoped>
.pw-statusbar {
  height: 108rpx;
  padding: 24rpx 40rpx 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex: none;
  color: var(--ink);
}

.pw-status-time {
  font-size: var(--text-sm);
  font-weight: 650;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}

.pw-status-icons {
  display: flex;
  align-items: center;
  gap: 7rpx;
}

.pw-status-spacer {
  height: var(--status-bar-height, 0px);
  flex: none;
}
</style>
