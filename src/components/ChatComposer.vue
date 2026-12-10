<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  running?: boolean
  placeholder?: string
  model?: string
}>()

const emit = defineEmits<{
  send: [text: string]
  stop: []
}>()

const draft = ref('')

function send(): void {
  const value = draft.value.trim()
  if (!value || props.running) return
  emit('send', value)
  draft.value = ''
}

function openSettings(): void {
  uni.navigateTo({ url: '/pages/run-settings/index' })
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}
</script>

<template>
  <view class="cw-composer-seat">
    <view class="cw-input-card">
      <view class="cw-input-line">
        <input
          v-model="draft"
          class="cw-input"
          type="text"
          :placeholder="placeholder || '继续输入…'"
          placeholder-class="cw-placeholder"
          :confirm-type="'send'"
          @confirm="send"
        />
      </view>
      <view class="cw-toolbar">
        <view class="cw-add" role="button" aria-label="添加附件" @tap="toast('添加附件')">
          <AppIcon name="plus" :size="15" :stroke-width="2.2" tone="ink2" />
        </view>
        <view class="cw-chip" role="button" @tap="openSettings">
          <text>默认权限</text>
          <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
        </view>
        <view class="cw-toolbar-right">
          <view class="cw-chip" role="button" @tap="toast(`模型：${model || 'DeepSeek V4'}`)">
            <text>{{ model === 'DeepSeek V4' ? 'V4' : model || 'V4' }}</text>
            <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
          </view>
          <view v-if="running" class="cw-stop" role="button" aria-label="停止运行" @tap="emit('stop')">
            <AppIcon name="stop" :size="12" tone="white" />
          </view>
          <view v-else class="cw-send" role="button" aria-label="发送" @tap="send">
            <AppIcon name="arrow-up" :size="17" :stroke-width="2.4" tone="white" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-composer-seat {
  flex: none;
  padding: 0 24rpx calc(18rpx + env(safe-area-inset-bottom));
  background: linear-gradient(180deg, rgba(245, 247, 244, 0) 0%, #f5f7f4 38%);
}

.cw-input-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding-top: 12rpx;
  border: 1rpx solid var(--line);
  border-radius: 32rpx;
  background: var(--surface);
  box-shadow: 0 12rpx 36rpx rgba(18, 24, 21, 0.08);
}

.cw-input-line {
  display: flex;
  align-items: flex-start;
  padding: 0 12rpx 0 26rpx;
}

.cw-input {
  width: 100%;
  height: 56rpx;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: 30rpx;
  line-height: 48rpx;
}

.cw-placeholder {
  color: var(--faint);
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 0 12rpx 10rpx;
}

.cw-add {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--surface-2);
  border: 1rpx solid var(--line);
  color: var(--ink-2);
}

.cw-add:active {
  background: var(--surface-3);
}

.cw-chip {
  min-height: 52rpx;
  display: inline-flex;
  align-items: center;
  gap: 5rpx;
  padding: 0 12rpx;
  border-radius: 14rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 24rpx;
  line-height: 36rpx;
  font-weight: 550;
  white-space: nowrap;
}

.cw-toolbar-right {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-left: auto;
}

.cw-send {
  width: 68rpx;
  height: 68rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 6rpx 16rpx rgba(29, 77, 56, 0.2);
}

.cw-send:active {
  transform: scale(0.94);
}

.cw-stop {
  width: 68rpx;
  height: 68rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--ink);
  color: #fff;
}
</style>
