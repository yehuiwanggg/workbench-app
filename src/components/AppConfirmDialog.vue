<script setup lang="ts">
withDefaults(defineProps<{
  visible: boolean
  title: string
  content?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  hideCancel?: boolean
}>(), {
  content: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false,
  hideCancel: false,
})

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()
</script>

<template>
  <view v-if="visible" class="dialog-mask" @tap="emit('cancel')" @touchmove.stop.prevent>
    <view class="dialog-card" @tap.stop>
      <text class="dialog-title">{{ title }}</text>
      <text v-if="content" class="dialog-content">{{ content }}</text>
      <view class="dialog-actions">
        <view v-if="!hideCancel" class="dialog-btn" role="button" @tap="emit('cancel')">{{ cancelText }}</view>
        <view
          class="dialog-btn is-primary"
          :class="{ 'is-danger': danger }"
          role="button"
          @tap="emit('confirm')"
        >
          {{ confirmText }}
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 56;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 48rpx;
  background: rgba(15, 23, 42, 0.36);
}

.dialog-card {
  width: 100%;
  max-width: 600rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 36rpx 32rpx 28rpx;
  border-radius: 32rpx;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.dialog-title {
  color: var(--ink);
  font-size: var(--text-lg);
  font-weight: 650;
  line-height: 1.35;
}

.dialog-content {
  color: var(--ink-2);
  font-size: var(--text-base);
  line-height: 1.6;
  white-space: pre-wrap;
}

.dialog-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 12rpx;
}

.dialog-btn {
  flex: 1;
  min-height: 84rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-base);
  font-weight: 600;
}

.dialog-btn.is-primary {
  background: var(--primary);
  color: #fff;
}

.dialog-btn.is-danger {
  background: var(--red);
  color: #fff;
}
</style>
