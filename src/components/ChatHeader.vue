<script setup lang="ts">
import AppIcon from './AppIcon.vue'

defineProps<{
  title: string
  subtitle: string
  online?: boolean
}>()

const emit = defineEmits<{
  back: []
  device: []
  more: []
}>()
</script>

<template>
  <view class="cw-head">
    <view class="cw-back" role="button" aria-label="返回" @tap="emit('back')">
      <AppIcon name="arrow-left" :size="19" :stroke-width="2" tone="ink" />
    </view>
    <view class="cw-headtext">
      <text class="cw-title">{{ title }}</text>
      <view class="cw-sub" role="button" @tap="emit('device')">
        <view v-if="online !== false" class="cw-online" />
        <text>{{ subtitle }}</text>
        <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
      </view>
    </view>
    <view class="cw-more" role="button" aria-label="更多" @tap="emit('more')">
      <AppIcon name="more" :size="19" tone="muted" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 4rpx 20rpx 14rpx 16rpx;
  border-bottom: 1rpx solid var(--line);
  background: rgba(247, 249, 246, 0.9);
  backdrop-filter: blur(24px);
}

.cw-back {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--ink);
  background: var(--surface);
  border: 1rpx solid var(--line);
}

.cw-back:active {
  background: var(--surface-3);
}

.cw-headtext {
  flex: 1;
  min-width: 0;
}

.cw-title {
  display: block;
  overflow: hidden;
  color: var(--ink);
  font-size: 30rpx;
  font-weight: 650;
  line-height: 40rpx;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-sub {
  display: inline-flex;
  align-items: center;
  gap: 7rpx;
  min-height: 40rpx;
  margin-top: 1rpx;
  padding: 3rpx 0;
  color: var(--muted);
  font-size: 23rpx;
  line-height: 32rpx;
}

.cw-online {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--green);
  box-shadow: 0 0 0 4rpx var(--green-soft);
  flex: none;
}

.cw-more {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--muted);
}

.cw-more:active {
  background: var(--surface-3);
}
</style>
