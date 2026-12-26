<script setup lang="ts">
interface ActionSheetItem {
  id: string
  label: string
  danger?: boolean
  hint?: string
}

withDefaults(defineProps<{
  visible: boolean
  title?: string
  items: ActionSheetItem[]
  cancelText?: string
}>(), {
  title: '',
  cancelText: '取消',
})

const emit = defineEmits<{
  select: [id: string]
  close: []
}>()

function choose(id: string): void {
  emit('select', id)
  emit('close')
}
</script>

<template>
  <view v-if="visible" class="action-mask" @tap="emit('close')" @touchmove.stop.prevent>
    <view class="action-sheet" @tap.stop>
      <text v-if="title" class="action-title">{{ title }}</text>
      <view class="action-list">
        <view
          v-for="item in items"
          :key="item.id"
          class="action-item"
          :class="{ 'is-danger': item.danger }"
          role="button"
          @tap="choose(item.id)"
        >
          <text class="action-label">{{ item.label }}</text>
          <text v-if="item.hint" class="action-hint">{{ item.hint }}</text>
        </view>
      </view>
      <view class="action-cancel" role="button" @tap="emit('close')">{{ cancelText }}</view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.action-mask {
  position: fixed;
  inset: 0;
  z-index: 55;
  display: flex;
  align-items: flex-end;
  background: rgba(15, 23, 42, 0.32);
}

.action-sheet {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
  border-radius: 36rpx 36rpx 0 0;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.action-title {
  padding: 8rpx 12rpx 0;
  color: var(--muted);
  font-size: var(--text-sm);
  text-align: center;
}

.action-list {
  display: flex;
  flex-direction: column;
  border-radius: 24rpx;
  background: var(--surface-2);
  overflow: hidden;
}

.action-item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  min-height: 96rpx;
  padding: 16rpx 24rpx;
  border-bottom: 1rpx solid var(--line);
  color: var(--ink);
  font-size: var(--text-base);
}

.action-item:last-child {
  border-bottom: 0;
}

.action-item:active {
  background: var(--primary-soft);
}

.action-item.is-danger {
  color: var(--red);
}

.action-label {
  font-weight: 600;
}

.action-hint {
  color: var(--muted);
  font-size: var(--text-xs);
}

.action-cancel {
  min-height: 96rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 24rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-base);
  font-weight: 600;
}
</style>
