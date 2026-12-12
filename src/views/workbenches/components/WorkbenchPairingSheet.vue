<script setup lang="ts">
defineProps<{
  visible: boolean
  code: string
  deviceName: string
  busy: boolean
  error: string
  canSubmit: boolean
}>()

const emit = defineEmits<{
  'update:code': [value: string]
  'update:deviceName': [value: string]
  cancel: []
  submit: []
}>()

function detailValue(event: Event): string {
  return (event as unknown as { detail: { value: string } }).detail.value
}
</script>

<template>
  <view v-if="visible" class="sheet-mask" @tap="emit('cancel')">
    <view class="sheet" @tap.stop>
      <text class="sheet-title">添加工作台</text>
      <text class="sheet-label">配对码</text>
      <input
        class="sheet-input"
        type="number"
        :value="code"
        :maxlength="6"
        placeholder="电脑上显示的 6 位配对码"
        focus
        confirm-type="done"
        @input="emit('update:code', detailValue($event))"
      />
      <text class="sheet-label">设备名称</text>
      <input
        class="sheet-input"
        :value="deviceName"
        :maxlength="32"
        placeholder="例如 我的手机"
        confirm-type="done"
        @input="emit('update:deviceName', detailValue($event))"
      />
      <text v-if="error" class="sheet-error">{{ error }}</text>
      <view class="sheet-actions">
        <view class="sheet-btn" role="button" @tap="emit('cancel')">取消</view>
        <view
          class="sheet-btn is-primary"
          :class="{ 'is-disabled': !canSubmit }"
          role="button"
          @tap="emit('submit')"
        >
          {{ busy ? '添加中…' : '添加' }}
        </view>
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

.sheet-label {
  margin-bottom: -12rpx;
  font-size: var(--text-xs);
  color: var(--muted);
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

.sheet-btn.is-disabled {
  opacity: 0.45;
}

.sheet-error {
  margin-top: -8rpx;
  color: var(--red);
  font-size: var(--text-xs);
}
</style>
