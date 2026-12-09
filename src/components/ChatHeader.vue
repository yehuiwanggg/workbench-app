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
      <AppIcon name="arrow-left" :size="20" :stroke-width="1.9" />
    </view>
    <view class="cw-headtext">
      <text class="cw-title">{{ title }}</text>
      <view class="cw-sub" role="button" @tap="emit('device')">
        <view v-if="online !== false" class="cw-online" />
        <text>{{ subtitle }}</text>
        <AppIcon name="chevron-down" :size="12" :stroke-width="1.8" />
      </view>
    </view>
    <view class="cw-more" role="button" aria-label="更多" @tap="emit('more')">
      <AppIcon name="more" :size="20" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 4rpx 24rpx 16rpx 16rpx;
  border-bottom: 1rpx solid rgba(0, 0, 0, 0.1);
  background: #fff;
}

.cw-back {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--ink);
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
  font-weight: 500;
  line-height: 44rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-sub {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  min-height: 48rpx;
  margin-top: 2rpx;
  padding: 6rpx 0;
  color: #6f747a;
  font-size: 24rpx;
  line-height: 36rpx;
}

.cw-online {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #22a06b;
  flex: none;
}

.cw-more {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: #6f747a;
}
</style>
