<script setup lang="ts">
import { computed } from 'vue'
import { useUpdateProgress } from '@/stores/update-progress'

const progress = useUpdateProgress()

const title = computed(() => {
  if (progress.phase === 'installing') return '正在打开安装程序'
  if (progress.phase === 'preparing') return '正在准备安装包'
  return '正在下载安装包'
})

const barStyle = computed(() => ({ width: `${progress.percent}%` }))

const percentText = computed(() => `${progress.percent}%`)

const sizeText = computed(() => {
  if (progress.totalBytes <= 0) return ''
  return `${formatBytes(progress.receivedBytes)} / ${formatBytes(progress.totalBytes)}`
})

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function swallow(): void {
  // 只负责挡住弹层背后的手势，不做任何动作。
}
</script>

<template>
  <view v-if="progress.visible" class="update-mask" @touchmove.stop.prevent="swallow">
    <view class="update-card">
      <text class="update-title">{{ title }}</text>
      <text v-if="progress.versionName" class="update-version">{{ progress.versionName }}</text>

      <template v-if="progress.phase !== 'installing'">
        <view class="update-track">
          <view class="update-fill" :style="barStyle" />
        </view>
        <view class="update-meta">
          <text class="update-percent">{{ percentText }}</text>
          <text v-if="sizeText" class="update-size">{{ sizeText }}</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped lang="scss">
/* 下载进度必须盖住页面上的所有弹层（底部弹层是 30），并且整块吞掉点击。 */
.update-mask {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 48rpx;
  background: rgba(15, 23, 42, 0.32);
}

.update-card {
  width: 100%;
  max-width: 560rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding: 40rpx 36rpx 32rpx;
  border-radius: 36rpx;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.update-title {
  font-size: var(--text-lg);
  font-weight: 650;
  color: var(--ink);
}

.update-version {
  font-size: var(--text-xs);
  color: var(--muted);
}

.update-track {
  height: 12rpx;
  margin-top: 28rpx;
  border-radius: 999rpx;
  background: var(--surface-3);
  overflow: hidden;
}

.update-fill {
  height: 100%;
  min-width: 0;
  border-radius: 999rpx;
  background: var(--primary);
  /* 进度回调是离散的，补一段线性过渡，视觉上就不会跟着数字一跳一跳。 */
  transition: width 140ms linear;
}

.update-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 8rpx;
  font-variant-numeric: tabular-nums;
}

.update-percent {
  font-size: var(--text-base);
  font-weight: 650;
  color: var(--primary);
}

.update-size {
  font-size: var(--text-xs);
  color: var(--faint);
}

@media (prefers-reduced-motion: reduce) {
  .update-fill {
    transition: none;
  }
}
</style>