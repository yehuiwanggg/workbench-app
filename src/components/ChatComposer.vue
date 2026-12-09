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
          <AppIcon name="plus" :size="15" :stroke-width="2" />
        </view>
        <view class="cw-chip" role="button" @tap="openSettings">
          <text>默认权限</text>
          <AppIcon name="chevron-down" :size="12" :stroke-width="1.8" />
        </view>
        <view class="cw-toolbar-right">
          <view class="cw-chip" role="button" @tap="toast(`模型：${model || 'DeepSeek V4'}`)">
            <text>{{ model === 'DeepSeek V4' ? 'V4' : model || 'V4' }}</text>
            <AppIcon name="chevron-down" :size="12" :stroke-width="1.8" />
          </view>
          <view v-if="running" class="cw-stop" role="button" aria-label="停止运行" @tap="emit('stop')">
            <AppIcon name="stop" :size="13" />
          </view>
          <view v-else class="cw-send" role="button" aria-label="发送" @tap="send">
            <AppIcon name="arrow-up" :size="18" :stroke-width="2.2" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-composer-seat {
  flex: none;
  padding: 0 32rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #fff;
}

.cw-input-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding-top: 16rpx;
  border-radius: 40rpx;
  background: #fff;
  box-shadow:
    0 0 0 1rpx rgba(0, 0, 0, 0.1),
    0 16rpx 48rpx rgba(15, 17, 21, 0.07);
}

.cw-input-line {
  display: flex;
  align-items: flex-start;
  padding: 0 16rpx 0 28rpx;
}

.cw-input {
  width: 100%;
  height: 56rpx;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: 32rpx;
  line-height: 48rpx;
}

.cw-placeholder {
  color: #6f747a;
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
  padding: 0 16rpx 12rpx;
}

.cw-add {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: #f1f2f4;
  color: var(--ink);
}

.cw-chip {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 0 12rpx;
  border-radius: 16rpx;
  color: #61666b;
  font-size: 26rpx;
  line-height: 40rpx;
  font-weight: 500;
  white-space: nowrap;
}

.cw-toolbar-right {
  display: flex;
  align-items: center;
  gap: 20rpx;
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
  background: #4176e6;
  color: #fff;
  transform: translateY(-4rpx);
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
  transform: translateY(-4rpx);
}
</style>
