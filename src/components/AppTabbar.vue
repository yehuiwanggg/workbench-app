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
      <AppIcon :name="tab.icon" :size="23" :stroke-width="active === tab.key ? 2.1 : 1.7" />
      <text>{{ tab.label }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.pw-tabbar {
  flex: none;
  height: calc(168rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx calc(64rpx + env(safe-area-inset-bottom));
  display: flex;
  align-items: flex-start;
  gap: 8rpx;
  background: rgba(255, 255, 255, 0.94);
  border-top: 1rpx solid var(--line);
}

.pw-tab {
  flex: 1;
  min-height: 88rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  color: var(--muted);
  font-size: 24rpx;
  line-height: 1.2;
  border-radius: var(--r-12);
}

.pw-tab.is-active {
  color: var(--ink);
  font-weight: 600;
}

.pw-tab.is-active :deep(.app-icon) {
  color: var(--green);
}
</style>
