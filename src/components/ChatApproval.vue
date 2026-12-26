<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import type { GatewayAttention } from '@/api/gateway'

const props = defineProps<{
  attention: GatewayAttention
  busy?: boolean
}>()

const emit = defineEmits<{
  decide: [decision: 'allow' | 'reject' | 'cancel']
}>()

const title = computed(() => {
  const name = props.attention.toolName?.trim()
  if (name && (!props.attention.title || props.attention.title === '需要确认')) return `允许使用 ${name}？`
  return props.attention.title || '需要确认'
})

const options = computed(() => {
  const list = props.attention.options ?? []
  return list.length > 0
    ? list
    : [
        { id: 'reject', label: '拒绝' },
        { id: 'allow', label: '允许一次' },
      ]
})

function toneOf(id: string): 'primary' | 'reject' | 'outline' {
  if (id === 'allow') return 'primary'
  if (id === 'reject') return 'reject'
  return 'outline'
}

function choose(id: string): void {
  if (props.busy) return
  if (id === 'allow' || id === 'reject' || id === 'cancel') emit('decide', id)
}
</script>

<template>
  <view class="chat-approval-card">
    <view class="chat-approval-strip">
      <view class="chat-approval-dot" />
      <text>授权申请</text>
    </view>
    <view class="chat-approval-body">
      <text class="chat-approval-title">{{ title }}</text>
      <text v-if="attention.detail" class="chat-approval-detail">{{ attention.detail }}</text>
    </view>
    <view class="chat-approval-actions">
      <view
        v-for="option in options"
        :key="option.id"
        class="chat-approval-btn"
        :class="[`is-${toneOf(option.id)}`, { 'is-disabled': busy }]"
        hover-class="is-pressed"
        @tap="choose(option.id)"
      >
        <AppIcon v-if="option.id === 'allow'" name="check" :size="15" tone="white" />
        <text>{{ option.label }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.chat-approval-card {
  max-height: 58vh;
  overflow: hidden auto;
  background: var(--surface);
  border: 1rpx solid rgba(180, 83, 9, 0.18);
  border-radius: var(--r-20);
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.14);
}

.chat-approval-strip {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 16rpx 24rpx;
  background: var(--warm-soft);
  color: var(--warm-ink);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 32rpx;
}

.chat-approval-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #d97706;
  box-shadow: 0 0 0 4rpx rgba(217, 119, 6, 0.12);
}

.chat-approval-body {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 20rpx 24rpx 4rpx;
}

.chat-approval-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  line-height: 1.45;
}

.chat-approval-detail {
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.55;
  word-break: break-all;
}

.chat-approval-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12rpx;
  padding: 20rpx 24rpx 24rpx;
}

.chat-approval-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  min-width: 132rpx;
  height: 72rpx;
  padding: 0 20rpx;
  border-radius: 18rpx;
  border: 1rpx solid var(--line-strong);
  background: var(--surface);
  color: var(--ink-2);
  font-size: var(--text-sm);
  font-weight: 600;
}

.chat-approval-btn.is-primary {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.chat-approval-btn.is-reject {
  border-color: rgba(220, 38, 38, 0.25);
  color: var(--red);
}

.chat-approval-btn.is-disabled {
  opacity: 0.45;
}

.chat-approval-btn.is-pressed {
  opacity: 0.72;
}
</style>
