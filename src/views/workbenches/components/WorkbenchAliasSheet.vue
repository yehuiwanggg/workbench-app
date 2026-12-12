<script setup lang="ts">
defineProps<{
  visible: boolean
  value: string
}>()

const emit = defineEmits<{
  'update:value': [value: string]
  cancel: []
  save: []
}>()

function onInput(event: Event): void {
  const detail = (event as unknown as { detail: { value: string } }).detail
  emit('update:value', detail.value)
}
</script>

<template>
  <view v-if="visible" class="sheet-mask" @tap="emit('cancel')">
    <view class="sheet" @tap.stop>
      <text class="sheet-title">工作台备注</text>
      <input
        class="sheet-input"
        :value="value"
        :maxlength="24"
        placeholder="例如 我的台式机"
        focus
        confirm-type="done"
        @input="onInput"
        @confirm="emit('save')"
      />
      <view class="sheet-actions">
        <view class="sheet-btn" role="button" @tap="emit('cancel')">取消</view>
        <view class="sheet-btn is-primary" role="button" @tap="emit('save')">保存</view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.sheet-mask {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: flex-end;
  background: rgba(15, 23, 42, 0.32);
}

.sheet {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 36rpx 36rpx calc(36rpx + env(safe-area-inset-bottom));
  border-radius: 40rpx 40rpx 0 0;
  background: var(--surface);
}

.sheet-title {
  font-size: var(--text-lg);
  font-weight: 650;
  color: var(--ink);
}

.sheet-input {
  height: 96rpx;
  padding: 0 24rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
  font-size: var(--text-base);
  color: var(--ink);
}

.sheet-actions {
  display: flex;
  gap: 20rpx;
}

.sheet-btn {
  flex: 1;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
  font-size: var(--text-base);
  color: var(--ink-2);
}

.sheet-btn.is-primary {
  background: var(--primary);
  color: #ffffff;
  font-weight: 600;
}
</style>
