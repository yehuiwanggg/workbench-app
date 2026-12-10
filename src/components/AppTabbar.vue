<script setup lang="ts">
import AppIcon from './AppIcon.vue'

type TabKey = 'sessions' | 'projects' | 'workbenches' | 'profile'

// floating：页面是整页滚动（不是「固定高度 + 内部滚动」）时，tabbar 必须脱离文档流贴底，
// 否则会跟着内容停在半页处。
const props = defineProps<{ active: TabKey; floating?: boolean }>()

// 四个一级入口在所有页面保持一致，避免不同页面出现不同 tab 组合、用户找不到入口。
const tabs: { key: TabKey; label: string; icon: string; path: string }[] = [
  { key: 'sessions', label: '会话', icon: 'message', path: '/pages/sessions/index' },
  { key: 'projects', label: '项目', icon: 'folder', path: '/pages/projects/index' },
  { key: 'workbenches', label: '工作台', icon: 'monitor', path: '/pages/workbenches/index' },
  { key: 'profile', label: '我的', icon: 'user', path: '/pages/profile/index' },
]

function go(tab: (typeof tabs)[number]): void {
  if (tab.key === props.active) return
  uni.reLaunch({ url: tab.path })
}
</script>

<template>
  <view class="pw-tabbar" :class="{ 'is-floating': floating }">
    <view
      v-for="tab in tabs"
      :key="tab.key"
      class="pw-tab"
      :class="{ 'is-active': active === tab.key }"
      role="button"
      :aria-label="tab.label"
      @tap="go(tab)"
    >
      <AppIcon
        :name="tab.icon"
        :size="21"
        :stroke-width="active === tab.key ? 2.2 : 1.8"
        :tone="active === tab.key ? 'green' : 'faint'"
      />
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
  background: rgba(255, 255, 255, 0.94);
  box-shadow: var(--shadow-float);
}

.pw-tabbar.is-floating {
  position: fixed;
  left: 24rpx;
  right: 24rpx;
  bottom: calc(14rpx + env(safe-area-inset-bottom));
  z-index: 20;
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
</style>