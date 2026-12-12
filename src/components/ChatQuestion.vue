<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import type { GatewayAnswer, GatewayQuestion } from '@/api/gateway'

const props = defineProps<{
  questions: GatewayQuestion[]
  busy?: boolean
}>()

const emit = defineEmits<{
  submit: [answers: GatewayAnswer[]]
}>()

const index = ref(0)
const selections = ref<Record<string, string[]>>({})
const customs = ref<Record<string, string>>({})

const current = computed<GatewayQuestion | null>(() => props.questions[index.value] ?? null)
const selected = computed(() => (current.value ? selections.value[current.value.id] ?? [] : []))
const custom = computed(() => (current.value ? customs.value[current.value.id] ?? '' : ''))
const canAdvance = computed(() => selected.value.length > 0 || custom.value.trim() !== '')
const isLast = computed(() => index.value >= props.questions.length - 1)

watch(
  () => props.questions.map((question) => question.id).join('|'),
  () => {
    index.value = 0
    selections.value = {}
    customs.value = {}
  },
)

function isSelected(label: string): boolean {
  return selected.value.includes(label)
}

function selectOption(label: string): void {
  if (!current.value || props.busy) return
  const id = current.value.id
  // 单选再点一次不取消：问题必须给出一个答案，避免空提交被服务端拒绝。
  if (current.value.multiSelect) {
    const currentSelection = selections.value[id] ?? []
    selections.value = {
      ...selections.value,
      [id]: currentSelection.includes(label)
        ? currentSelection.filter((item) => item !== label)
        : [...currentSelection, label],
    }
  } else {
    selections.value = { ...selections.value, [id]: [label] }
    customs.value = { ...customs.value, [id]: '' }
  }
}

function updateCustom(value: string): void {
  if (!current.value) return
  customs.value = { ...customs.value, [current.value.id]: value }
  // 自定义答案优先；一旦开始输入就清掉选项选择，避免服务端收到互相矛盾的两份答案。
  if (value.trim() !== '') {
    selections.value = { ...selections.value, [current.value.id]: [] }
  }
}

function onInput(event: Event): void {
  const detail = (event as unknown as { detail?: { value?: string } }).detail
  updateCustom(typeof detail?.value === 'string' ? detail.value : '')
}

function collectAnswers(): GatewayAnswer[] {
  return props.questions.map((question) => {
    const answer: GatewayAnswer = {
      id: question.id,
      selected: selections.value[question.id] ?? [],
    }
    const freeText = (customs.value[question.id] ?? '').trim()
    if (freeText !== '') answer.custom = freeText
    return answer
  })
}

function goNext(): void {
  if (!canAdvance.value || props.busy) return
  if (isLast.value) {
    emit('submit', collectAnswers())
    return
  }
  index.value += 1
}

function goBack(): void {
  if (index.value > 0) index.value -= 1
}
</script>

<template>
  <view v-if="current" class="chat-question-card">
    <view class="chat-question-head">
        <view class="chat-question-heading">
          <text class="chat-question-eyebrow">{{ current.header || '需要你确认' }}</text>
          <text class="chat-question-title">{{ current.question }}</text>
          <text v-if="current.detail" class="chat-question-detail">{{ current.detail }}</text>
        </view>
      </view>

      <view class="chat-question-body">
        <view class="chat-question-options">
          <view
            v-for="option in current.options"
            :key="option.label"
            class="chat-question-option"
            :class="{ 'is-selected': isSelected(option.label) }"
            hover-class="is-pressed"
            @tap="selectOption(option.label)"
          >
            <view
              class="chat-question-radio"
              :class="{ 'is-on': isSelected(option.label), 'is-multi': current.multiSelect }"
            >
              <AppIcon v-if="isSelected(option.label)" name="check" :size="12" :stroke-width="3" tone="white" />
            </view>
            <view class="chat-question-copy">
              <text class="chat-question-label">{{ option.label }}</text>
              <text v-if="option.description" class="chat-question-desc">{{ option.description }}</text>
            </view>
          </view>

          <view class="chat-question-custom" :class="{ 'is-filled': custom.trim() !== '' }">
            <view class="chat-question-custom-icon">
              <AppIcon name="plus" :size="17" tone="primary" />
            </view>
            <input
              class="chat-question-input"
              :value="custom"
              :disabled="busy"
              placeholder="输入你的答案"
              placeholder-class="chat-question-placeholder"
              :maxlength="1000"
              @input="onInput"
            />
          </view>
        </view>
      </view>

      <view class="chat-question-footer">
        <view class="chat-question-pager">
          <view
            class="chat-question-arrow"
            :class="{ 'is-disabled': index === 0 }"
            hover-class="is-pressed"
            @tap="goBack"
          >
            <AppIcon name="chevron-left" :size="17" tone="faint" />
          </view>
          <text class="chat-question-progress">{{ index + 1 }} / {{ questions.length }}</text>
          <view
            class="chat-question-arrow"
            :class="{ 'is-disabled': isLast }"
            hover-class="is-pressed"
            @tap="index = Math.min(index + 1, questions.length - 1)"
          >
            <AppIcon name="chevron-right" :size="17" tone="faint" />
          </view>
        </view>
        <view
          class="chat-question-submit"
          :class="{ 'is-disabled': !canAdvance || busy }"
          hover-class="is-pressed"
          @tap="goNext"
        >
          <text>{{ busy ? '提交中' : isLast ? '提交' : '下一题' }}</text>
        </view>
      </view>
  </view>
</template>

<style scoped>
.chat-question-card {
  display: flex;
  flex-direction: column;
  /* 兜底值：父级会按实际窗口高度传内联 max-height，自由窗口里不会被裁掉。 */
  max-height: 58vh;
  overflow: hidden;
  background: var(--surface);
  border: 1rpx solid var(--line);
  border-radius: var(--r-20);
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.12);
}

.chat-question-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 22rpx 22rpx 10rpx;
}

.chat-question-heading {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.chat-question-eyebrow {
  color: var(--primary);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.chat-question-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 600;
  line-height: 1.45;
}

.chat-question-detail {
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.chat-question-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.chat-question-options {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 6rpx 22rpx 8rpx;
}

.chat-question-option {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 16rpx 14rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 18rpx;
  background: var(--surface);
}

.chat-question-option.is-selected {
  border-color: rgba(11, 99, 240, 0.42);
  background: var(--primary-soft);
}

.chat-question-radio {
  display: flex;
  flex: 0 0 34rpx;
  align-items: center;
  justify-content: center;
  width: 34rpx;
  height: 34rpx;
  margin-top: 4rpx;
  border: 2rpx solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
}

.chat-question-radio.is-multi {
  border-radius: 10rpx;
}

.chat-question-radio.is-on {
  border-color: var(--primary);
  background: var(--primary);
}

.chat-question-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3rpx;
  min-width: 0;
}

.chat-question-label {
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.45;
}

.chat-question-desc {
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.chat-question-custom {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 76rpx;
  padding: 0 16rpx;
  border: 1rpx dashed var(--line-strong);
  border-radius: 18rpx;
  background: var(--surface-2);
}

.chat-question-custom.is-filled {
  border-style: solid;
  border-color: rgba(11, 99, 240, 0.38);
  background: var(--primary-soft);
}

.chat-question-custom-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  background: var(--surface);
}

.chat-question-input {
  flex: 1;
  min-height: 76rpx;
  color: var(--ink);
  font-size: var(--text-sm);
}

.chat-question-placeholder {
  color: var(--faint);
}

.chat-question-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 22rpx 20rpx;
}

.chat-question-pager {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.chat-question-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  background: var(--surface-2);
}

.chat-question-arrow.is-disabled {
  opacity: 0.35;
}

.chat-question-progress {
  min-width: 52rpx;
  color: var(--muted);
  font-size: var(--text-xs);
  text-align: center;
}

.chat-question-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 132rpx;
  height: 66rpx;
  padding: 0 22rpx;
  border-radius: 16rpx;
  background: var(--primary);
  color: #fff;
  font-size: var(--text-sm);
  font-weight: 600;
}

.chat-question-submit.is-disabled {
  background: var(--surface-3);
  color: var(--faint);
}

.chat-question-seat .is-pressed {
  opacity: 0.72;
}
</style>
