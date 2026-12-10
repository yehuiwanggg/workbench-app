<script setup lang="ts">
import AppIcon from './AppIcon.vue'

type TabKey = 'sessions' | 'projects' | 'workbenches' | 'profile'

// 四个一级页面统一成「pw-screen 竖向 flex + pw-page 自己滚动」，tabbar 作为 flex 末尾的固定高度块，
// 不遮挡内容、也不跟着列表滚走。
const props = defineProps<{ active: TabKey }>()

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
  <view class="pw-tabbar">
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
  /* 底下留出安全区，四个页面统一用 24rpx 侧边距，和工作台/项目卡片对齐。 */
  margin: 8rpx 24rpx calc(14rpx + env(safe-area-inset-bottom));
  padding: 8rpx;
  display: flex;
  align-items: stretch;
  gap: 4rpx;
  border: 1rpx solid rgba(255, 255, 255, 0.9);
  border-radius: 34rpx;
  background: rgba(255, 255, 255, 0.72);
  box-shadow: var(--shadow-float);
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