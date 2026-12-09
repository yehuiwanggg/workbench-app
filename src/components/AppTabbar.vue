<script setup lang="ts">
import AppIcon from './AppIcon.vue'

const props = defineProps<{ active: 'sessions' | 'projects' | 'profile' }>()

const tabs = [
  { key: 'sessions' as const, label: '会话', icon: 'message', path: '/pages/sessions/index' },
  { key: 'projects' as const, label: '项目', icon: 'grid', path: '/pages/projects/index' },
  { key: 'profile' as const, label: '我的', icon: 'user', path: '/pages/profile/index' },
]

function go(tab: (typeof tabs)[number]): void {
  if (tab.key === props.active) return
  uni.reLaunch({ url: tab.path })
}
</script>

<template>
  <view class="pw-tabbar">
    <view
      v-for="tab in tabs"
      :key="tab.key"
      class="pw-tab"
      :class="{ 'is-active': active === tab.key }"
      @tap="go(tab)"
    >
      <AppIcon :name="tab.icon" :size="21" :stroke-width="active === tab.key ? 2.2 : 1.8" />
      <text>{{ tab.label }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.pw-tabbar {
  flex: none;
  height: 112rpx;
  margin: 0 24rpx calc(14rpx + env(safe-area-inset-bottom));
  padding: 8rpx;
  display: flex;
  align-items: stretch;
  gap: 4rpx;
  border: 1rpx solid rgba(255, 255, 255, 0.9);
  border-radius: 34rpx;
  background: rgba(255, 255, 255, 0.88);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(24px);
}

.pw-tab {
  flex: 1;
  min-height: 96rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  color: var(--faint);
  font-size: 24rpx;
  line-height: 1.2;
  border-radius: 26rpx;
  transition: background-color 160ms ease, color 160ms ease;
}

.pw-tab.is-active {
  color: var(--green);
  background: var(--green-soft);
  font-weight: 650;
}

.pw-tab.is-active :deep(.app-icon) {
  color: var(--green);
}
</style>
