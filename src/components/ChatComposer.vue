<script setup lang="ts">
import { computed, ref } from 'vue'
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

// 只有输入了内容才让发送键亮起，避免空按一下没有任何反馈。
const canSend = computed(() => draft.value.trim().length > 0 && !props.running)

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
      <view class="cw-input-row">
        <input
          v-model="draft"
          class="cw-input"
          type="text"
          :placeholder="placeholder || '继续输入…'"
          placeholder-class="cw-placeholder"
          :confirm-type="'send'"
          @confirm="send"
        />
        <view
          v-if="running"
          class="cw-send is-stop"
          role="button"
          aria-label="停止运行"
          @tap="emit('stop')"
        >
          <AppIcon name="stop" :size="12" tone="white" />
        </view>
        <view
          v-else
          class="cw-send"
          :class="{ 'is-idle': !canSend }"
          role="button"
          :aria-label="canSend ? '发送' : '输入内容后可发送'"
          @tap="send"
        >
          <AppIcon name="arrow-up" :size="17" :stroke-width="2.4" :tone="canSend ? 'white' : 'faint'" />
        </view>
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
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-composer-seat {
  flex: none;
  padding: 10rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #f5f7f4;
  border-top: 1rpx solid rgba(18, 24, 21, 0.05);
}

.cw-input-card {
  display: flex;
  flex-direction: column;
  padding: 8rpx 10rpx 6rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: 0 10rpx 28rpx rgba(18, 24, 21, 0.06);
}

.cw-input-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding-left: 12rpx;
}

.cw-input {
  flex: 1;
  min-width: 0;
  height: 68rpx;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: 30rpx;
  line-height: 44rpx;
}

.cw-placeholder {
  color: var(--faint);
}

.cw-send {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary);
  color: #fff;
  transition: background-color 160ms ease, transform 160ms ease;
}

.cw-send:active {
  transform: scale(0.94);
}

/* 空输入时发送键退成装饰态，不再是一颗看起来能点的实心按钮。 */
.cw-send.is-idle {
  background: var(--surface-3);
  box-shadow: none;
}

.cw-send.is-stop {
  background: var(--ink);
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 2rpx 4rpx 2rpx 8rpx;
}

.cw-add {
  width: 48rpx;
  height: 48rpx;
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
  min-height: 48rpx;
  display: inline-flex;
  align-items: center;
  gap: 5rpx;
  padding: 0 14rpx;
  border-radius: 999rpx;
  background: rgba(18, 24, 21, 0.045);
  color: var(--muted);
  font-size: 23rpx;
  line-height: 40rpx;
  font-weight: 550;
  white-space: nowrap;
}

.cw-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-left: auto;
}
</style>