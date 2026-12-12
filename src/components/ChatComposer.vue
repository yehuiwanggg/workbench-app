<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { chooseAttachments, MAX_ATTACHMENTS, type PickedAttachment } from '@/services/attachment-picker'

const props = defineProps<{
  running?: boolean
  /** 工作台离线：输入、发送和两个 chip 都不可用，避免用户在连不上的时候反复试。 */
  offline?: boolean
  placeholder?: string
  model?: string
  permission?: string
}>()

const emit = defineEmits<{
  send: [text: string, attachments?: PickedAttachment[]]
  stop: []
  pickModel: []
  pickPermission: []
}>()

const draft = ref('')
const attachments = ref<PickedAttachment[]>([])
const attaching = ref(false)
// auto-height 在 App 端会把内部容器撑到全高、盖住下面的模型/权限行，
// 这里改成按行数自己算高度：最多 6 行，再多就在输入框内部滚动。
const MAX_INPUT_LINES = 6
const lineCount = ref(1)
const inputHeight = computed(() => {
  const lines = Math.min(MAX_INPUT_LINES, Math.max(1, lineCount.value))
  return `${lines * 44 + 16}rpx`
})

function onLineChange(event: Event): void {
  const detail = (event as unknown as { detail?: { lineCount?: number } }).detail
  if (typeof detail?.lineCount === 'number') lineCount.value = detail.lineCount
}

// 文字和附件至少有一样才让发送键亮起；运行中不允许再发。
const canSend = computed(
  () =>
    (draft.value.trim().length > 0 || attachments.value.length > 0) &&
    !props.running &&
    !props.offline &&
    !attaching.value,
)

const canAddMore = computed(() => attachments.value.length < MAX_ATTACHMENTS)

const placeholderText = computed(
  () => (props.offline ? '工作台离线，暂时不能发送' : props.placeholder || '给工作台发消息…'),
)

async function attach(): Promise<void> {
  if (props.offline || attaching.value || !canAddMore.value) return
  attaching.value = true
  try {
    const picked = await chooseAttachments()
    const merged = [...attachments.value]
    for (const file of picked) {
      // 同一个文件重复选中时不叠加，按名称+大小去重。
      const duplicated = merged.some((item) => item.name === file.name && item.size === file.size)
      if (!duplicated && merged.length < MAX_ATTACHMENTS) merged.push(file)
    }
    attachments.value = merged
    if (attachments.value.length >= MAX_ATTACHMENTS && picked.length > 0) {
      toast(`一次最多带 ${MAX_ATTACHMENTS} 个文件`)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '选择文件失败'
    if (message !== '已取消选择') toast(message)
  } finally {
    attaching.value = false
  }
}

function removeAttachment(index: number): void {
  attachments.value = attachments.value.filter((_item, itemIndex) => itemIndex !== index)
}

function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function send(): void {
  if (props.offline) {
    toast('工作台离线，暂时不能发送')
    return
  }
  const value = draft.value.trim()
  if ((!value && attachments.value.length === 0) || props.running || attaching.value) return
  emit('send', value, attachments.value.length > 0 ? [...attachments.value] : undefined)
  draft.value = ''
  attachments.value = []
  lineCount.value = 1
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
          :style="{ height: inputHeight }"
          :disabled="offline"
          :auto-height="false"
          :maxlength="8000"
          :show-confirm-bar="false"
          :placeholder="placeholderText"
          placeholder-class="cw-placeholder"
          :confirm-type="'send'"
          @linechange="onLineChange"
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
          <AppIcon name="stop" :size="20" tone="white" />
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
      <view v-if="attachments.length > 0" class="cw-attachment-list">
        <view v-for="(file, index) in attachments" :key="`${file.name}-${file.size}-${index}`" class="cw-attachment">
          <AppIcon name="file" :size="15" :stroke-width="1.8" tone="muted" />
          <text class="cw-attachment-name">{{ file.name }}</text>
          <text v-if="fileSize(file.size)" class="cw-attachment-size">{{ fileSize(file.size) }}</text>
          <view class="cw-attachment-remove" role="button" aria-label="移除文件" @tap="removeAttachment(index)">
            <AppIcon name="x" :size="12" :stroke-width="2" tone="muted" />
          </view>
        </view>
      </view>
      <view class="cw-toolbar">
        <view
          class="cw-add"
          :class="{ 'is-disabled': offline || attaching || !canAddMore }"
          role="button"
          :aria-label="canAddMore ? '选择文件' : `最多 ${MAX_ATTACHMENTS} 个文件`"
          @tap="attach"
        >
          <AppIcon v-if="!attaching" name="plus" :size="16" :stroke-width="2.2" tone="muted" />
          <text v-else class="cw-add-loading">…</text>
        </view>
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
          <text class="cw-chip-text">{{ model || '默认模型' }}</text>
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
  background: var(--primary);
  box-shadow: 0 6rpx 16rpx rgba(22, 119, 255, 0.28);
}

.cw-attachment-list {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
  margin: 2rpx 0 4rpx;
}

.cw-attachment {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 8rpx 10rpx 8rpx 12rpx;
  border-radius: 14rpx;
  background: var(--surface-2);
  font-size: var(--text-xs);
  line-height: 32rpx;
}

.cw-attachment-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--ink);
}

.cw-attachment-size {
  flex: none;
  color: var(--faint);
}

.cw-attachment-remove {
  width: 40rpx;
  height: 40rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 0 0 0 2rpx;
}

.cw-add {
  width: 56rpx;
  height: 56rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface-2);
  transition: background-color 160ms ease;
}

.cw-add.is-disabled {
  opacity: 0.55;
}

.cw-add-loading {
  color: var(--faint);
  font-size: 24rpx;
  line-height: 1;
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
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
}

/* text 是 flex 子项，省略号必须落在真正承载文字的元素上；
 * 只在 chip 容器上写 text-overflow 不会生效。 */
.cw-chip-text {
  display: block;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cw-chip.is-disabled {
  color: var(--faint);
  opacity: 0.55;
}
</style>
