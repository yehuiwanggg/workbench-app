<script setup lang="ts">
const props = defineProps<{ active: 'workbenches' | 'profile' }>()

function go(target: 'workbenches' | 'profile'): void {
  if (target === props.active) return
  uni.reLaunch({
    url: target === 'workbenches' ? '/pages/workbenches/index' : '/pages/profile/index',
  })
}
</script>

<template>
  <view class="tabs">
    <view class="tab" :class="{ 'tab-active': active === 'workbenches' }" @tap="go('workbenches')">
      <view class="grid-icon">
        <view class="grid-cell" />
        <view class="grid-cell" />
        <view class="grid-cell" />
        <view class="grid-cell" />
      </view>
      <text class="tab-label">工作台</text>
    </view>
    <view class="tab" :class="{ 'tab-active': active === 'profile' }" @tap="go('profile')">
      <view class="person-icon">
        <view class="person-head" />
        <view class="person-body" />
      </view>
      <text class="tab-label">我的</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.tabs {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(104rpx + env(safe-area-inset-bottom));
  padding-bottom: env(safe-area-inset-bottom);
  background: rgba(255, 255, 255, 0.94);
  border-top: 1rpx solid var(--line);
  display: flex;
  align-items: stretch;
  z-index: 20;
}

.tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  color: var(--faint);
}

.tab-active {
  color: var(--ink);
}

.tab-label {
  font-size: 21rpx;
  line-height: 1.3;
}

.grid-icon {
  width: 38rpx;
  height: 38rpx;
  display: flex;
  flex-wrap: wrap;
  gap: 5rpx;
}

.grid-cell {
  width: 16rpx;
  height: 16rpx;
  border-radius: 4rpx;
  background: currentColor;
}

.person-icon {
  width: 38rpx;
  height: 38rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.person-head {
  width: 15rpx;
  height: 15rpx;
  border-radius: 50%;
  background: currentColor;
  margin-top: 3rpx;
}

.person-body {
  width: 28rpx;
  height: 14rpx;
  margin-top: 4rpx;
  border-radius: 14rpx 14rpx 4rpx 4rpx;
  background: currentColor;
}
</style>
