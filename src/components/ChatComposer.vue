<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  running?: boolean
  /** 工作台离线：输入、发送和两个 chip 都不可用，避免用户在连不上的时候反复试。 */
  offline?: boolean
  placeholder?: string
  model?: string
  permission?: string
}>()

const emit = defineEmits<{
  send: [text: string]
  stop: []
  pickModel: []
  pickPermission: []
}>()

const draft = ref('')

// 只有输入了内容才让发送键亮起，避免空按一下没有任何反馈。
const canSend = computed(() => draft.value.trim().length > 0 && !props.running && !props.offline)

const placeholderText = computed(
  () => (props.offline ? '工作台离线，暂时不能发送' : props.placeholder || '给工作台发消息…'),
)

function send(): void {
  if (props.offline) {
    toast('工作台离线，暂时不能发送')
    return
  }
  const value = draft.value.trim()
  if (!value || props.running) return
  emit('send', value)
  draft.value = ''
}

/** Enter 发送、Shift+Enter 换行；中文输入法组字期间的 Enter 绝不能当成发送。 */
function onKeydown(event: Event): void {
  const keyboard = event as KeyboardEvent
  if (keyboard.key !== 'Enter' || keyboard.shiftKey) return
  if (keyboard.isComposing || keyboard.keyCode === 229) return
  keyboard.preventDefault()
  send()
}

function pick(kind: 'model' | 'permission'): void {
  if (props.offline) {
    toast('工作台离线，暂时不能修改')
    return
  }
  if (kind === 'model') emit('pickModel')
  else emit('pickPermission')
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}
</script>

<template>
  <view class="cw-composer-seat">
    <view class="cw-input-card" :class="{ 'is-offline': offline }">
      <view class="cw-input-row">
        <textarea
          v-model="draft"
          class="cw-input"
          :disabled="offline"
          :auto-height="true"
          :maxlength="8000"
          :show-confirm-bar="false"
          :placeholder="placeholderText"
          placeholder-class="cw-placeholder"
          :confirm-type="'send'"
          @keydown="onKeydown"
          @confirm="send"
        />
        <view
          v-if="running && !offline"
          class="cw-send is-stop"
          role="button"
          aria-label="停止运行"
          @tap="emit('stop')"
        >
          <AppIcon name="stop" :size="13" tone="white" />
        </view>
        <view
          v-else
          class="cw-send"
          :class="{ 'is-idle': !canSend }"
          role="button"
          :aria-label="offline ? '工作台离线，暂时不能发送' : canSend ? '发送' : '输入内容后可发送'"
          @tap="send"
        >
          <AppIcon name="arrow-up" :size="18" :stroke-width="2.4" :tone="canSend ? 'white' : 'faint'" />
        </view>
      </view>
      <view class="cw-toolbar">
        <view
          class="cw-chip"
          :class="{ 'is-disabled': offline }"
          role="button"
          aria-label="选择权限"
          @tap="pick('permission')"
        >
          <AppIcon name="shield" :size="12" :stroke-width="2" tone="muted" />
          <text>{{ permission || '默认权限' }}</text>
          <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
        </view>
        <view
          class="cw-chip cw-chip-model"
          :class="{ 'is-disabled': offline }"
          role="button"
          aria-label="选择模型"
          @tap="pick('model')"
        >
          <text>{{ model || '默认模型' }}</text>
          <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-composer-seat {
  flex: none;
  padding: 10rpx 24rpx calc(14rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.94);
  border-top: 1rpx solid var(--line);
  backdrop-filter: blur(20px);
}

.cw-input-card {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 14rpx 12rpx 10rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 32rpx;
  background: var(--surface);
  box-shadow: 0 10rpx 30rpx rgba(15, 23, 42, 0.06);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

/* 输入聚焦时给一圈淡蓝光，和网页端输入框的聚焦反馈一致。 */
.cw-input-card:focus-within {
  border-color: rgba(22, 119, 255, 0.45);
  box-shadow: 0 0 0 4rpx rgba(22, 119, 255, 0.08);
}

.cw-input-card.is-offline {
  background: var(--surface-2);
  box-shadow: none;
}

.cw-input-card.is-offline .cw-input {
  color: var(--muted);
}

.cw-input-row {
  display: flex;
  align-items: flex-end;
  gap: 12rpx;
  min-width: 0;
}

.cw-input {
  flex: 1;
  min-width: 0;
  min-height: 52rpx;
  max-height: 300rpx;
  padding: 8rpx 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: var(--text-md);
  line-height: 44rpx;
}

.cw-placeholder {
  color: var(--faint);
}

.cw-send {
  width: 80rpx;
  height: 80rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 6rpx 16rpx rgba(22, 119, 255, 0.28);
  transition: background-color 160ms ease, transform 160ms ease, box-shadow 160ms ease;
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
  box-shadow: none;
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 0 0 0 2rpx;
}

.cw-chip {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 40rpx;
  font-weight: 550;
  white-space: nowrap;
}

.cw-chip-model {
  margin-left: auto;
  max-width: 46%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cw-chip.is-disabled {
  color: var(--faint);
  opacity: 0.55;
}
</style>
