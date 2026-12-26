<script setup lang="ts">
/**
 * 会话页头部的子智能体气泡：列出当前会话的直接子智能体、状态和耗时。
 * 点一行进入该子智能体的只读会话页。
 */
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { GatewaySubagent } from '@/api/gateway'

const props = defineProps<{ items: GatewaySubagent[]; top?: number; maxHeight?: number }>()

// 气泡默认贴着头部下沿；父组件量到头部位置后传进来，避免遮住标题栏。
const popStyle = computed(() => ({
  top: props.top && props.top > 0 ? `${props.top}px` : '104rpx',
  ...(props.maxHeight && props.maxHeight > 0 ? { maxHeight: `${props.maxHeight}px` } : {}),
}))
const listStyle = computed(() =>
  props.maxHeight && props.maxHeight > 0
    ? { maxHeight: `${Math.max(160, props.maxHeight - 56)}px` }
    : {},
)

const emit = defineEmits<{
  (event: 'select', child: GatewaySubagent): void
  (event: 'close'): void
}>()

/** 最新创建的排最上面；列表里正在运行的还会有呼吸动画。 */
const orderedItems = computed(() =>
  [...props.items].sort((left, right) => (Number(right.createdAt) || 0) - (Number(left.createdAt) || 0)),
)

function titleOf(child: GatewaySubagent): string {
  return child.label || child.name || '子智能体'
}

function statusOf(child: GatewaySubagent): string {
  switch (child.status) {
    case 'running':
      return '运行中'
    case 'completed':
      return '已完成'
    case 'failed':
      return '失败'
    default:
      return '已取消'
  }
}

function durationOf(child: GatewaySubagent): string {
  const ms = child.durationMs
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`
  return `${Math.floor(minutes / 60)} 时 ${minutes % 60} 分`
}
</script>

<template>
  <view class="cw-sub-mask" @tap="emit('close')">
    <view class="cw-sub-pop" :style="popStyle" @tap.stop>
      <view class="cw-sub-head">
        <text class="cw-sub-title">子智能体</text>
        <text class="cw-sub-count">{{ items.length }}</text>
      </view>
      <scroll-view scroll-y class="cw-sub-list" :style="listStyle">
        <view
          v-for="child in orderedItems"
          :key="child.id"
          class="cw-sub-row"
          :class="{ 'is-running': child.status === 'running' }"
          role="button"
          @tap="emit('select', child)"
        >
          <view class="cw-sub-dot" :class="`is-${child.status}`" />
          <view class="cw-sub-main">
            <text class="cw-sub-name">{{ titleOf(child) }}</text>
            <text class="cw-sub-meta">
              {{ statusOf(child) }}{{ durationOf(child) ? ` · ${durationOf(child)}` : '' }}
            </text>
          </view>
          <AppIcon name="chevron-right" :size="12" :stroke-width="2" tone="faint" />
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-sub-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 60;
}

.cw-sub-pop {
  position: absolute;
  top: 104rpx;
  right: 20rpx;
  width: 560rpx;
  max-width: calc(100vw - 40rpx);
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  padding: 16rpx 0 8rpx;
  border-radius: 20rpx;
  border: 1rpx solid var(--line-strong);
  background: var(--surface);
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.16);
}

.cw-sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 22rpx 12rpx;
}

.cw-sub-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: #1f2a44;
}

.cw-sub-count {
  font-size: var(--text-xs);
  color: #94a3b8;
}

.cw-sub-list {
  max-height: 58vh;
}

.cw-sub-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 22rpx;
}

.cw-sub-row:active {
  background: var(--surface-2);
}

.cw-sub-dot {
  flex: none;
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
}

.cw-sub-dot.is-running {
  background: #0b63f0;
  box-shadow: 0 0 0 4rpx rgba(11, 99, 240, 0.16);
  animation: cw-sub-dot-pulse 1.4s ease-in-out infinite;
}

@keyframes cw-sub-dot-pulse {
  0%,
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 4rpx rgba(11, 99, 240, 0.16);
  }
  50% {
    transform: scale(1.35);
    box-shadow: 0 0 0 8rpx rgba(11, 99, 240, 0.06);
  }
}

.cw-sub-row.is-running .cw-sub-meta {
  color: #0b63f0;
  animation: cw-sub-meta-breath 1.6s ease-in-out infinite;
}

@keyframes cw-sub-meta-breath {
  0%,
  100% {
    opacity: 0.62;
  }
  50% {
    opacity: 1;
  }
}

.cw-sub-dot.is-completed {
  background: #12b76a;
}

.cw-sub-dot.is-failed {
  background: #dc2626;
}

.cw-sub-dot.is-cancelled {
  background: #c4cbd8;
}

.cw-sub-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.cw-sub-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-sm);
  color: #1f2a44;
}

.cw-sub-meta {
  font-size: var(--text-xs);
  color: #94a3b8;
}
</style>
