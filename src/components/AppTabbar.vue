<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import type { TabKey } from '@/types/navigation'

// 受控 Tabbar：只上报意图，由 Shell 切换视图。这样切换不再 reLaunch 整页，页面状态和滚动位置都保留。
const props = defineProps<{ active: TabKey }>()
const emit = defineEmits<{ change: [tab: TabKey] }>()

const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: 'home', label: '首页', icon: 'home' },
  { key: 'sessions', label: '会话', icon: 'message' },
  { key: 'projects', label: '项目', icon: 'folder' },
  { key: 'workbenches', label: '工作台', icon: 'monitor' },
  { key: 'profile', label: '我的', icon: 'user' },
]

function go(tab: TabKey): void {
  if (tab === props.active) return
  emit('change', tab)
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
      @tap="go(tab.key)"
    >
      <view class="pw-tab-icon">
        <AppIcon
          :name="tab.icon"
          :size="22"
          :stroke-width="active === tab.key ? 2.2 : 1.8"
          :tone="active === tab.key ? 'primary' : 'faint'"
        />
      </view>
      <text>{{ tab.label }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
/* 原生风格底栏：白色半透明 + 顶部发丝线，切换只改状态，不再出现整页闪屏。 */
.pw-tabbar {
  flex: none;
  display: flex;
  align-items: stretch;
  height: calc(112rpx + env(safe-area-inset-bottom));
  padding: 8rpx 12rpx env(safe-area-inset-bottom);
  border-top: 1rpx solid var(--line);
  background: var(--surface-translucent);
  backdrop-filter: blur(20px);
}

.pw-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.2;
  border-radius: 20rpx;
  transition: color 160ms ease;
}

.pw-tab-icon {
  width: 56rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  transition: background-color 160ms ease;
}

.pw-tab.is-active {
  color: var(--primary);
  font-weight: 650;
}

.pw-tab.is-active .pw-tab-icon {
  background: var(--primary-soft);
}

.pw-tab:active .pw-tab-icon {
  background: var(--surface-3);
}
</style>
