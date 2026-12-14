<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import { formatExecutionDuration } from '@/components/chat/execution-types'
import type { RunPanelView, RunStepView } from '@/components/chat/turn-model'
import type { GatewayChangesSummary } from '@/api/gateway'

const props = defineProps<{
  run: RunPanelView | null
  /** attachmentId → data URL；步骤展开时显示工具结果里的图片。 */
  imageSrc?: Record<string, string>
  /** 这一轮的文件改动清单；没有改动时为 null。 */
  changes?: GatewayChangesSummary | null
}>()

const expanded = ref(false)
/** 展开状态下再看某一条思考全文：一次只开一条，避免把列表撑成正文。 */
const openStepKey = ref('')
const changesOpen = ref(false)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

function syncTimer(): void {
  if (props.run?.running === true) {
    if (timer === null) timer = setInterval(() => (now.value = Date.now()), 1000)
    return
  }
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

onMounted(syncTimer)
onUnmounted(() => {
  if (timer !== null) clearInterval(timer)
  timer = null
})
watch(() => props.run?.running, syncTimer)

const durationText = computed(() => {
  const run = props.run
  if (!run) return ''
  if (run.running && run.startedAt !== null) {
    return formatExecutionDuration(now.value - run.startedAt)
  }
  if (run.durationMs !== null && run.durationMs > 0) return formatExecutionDuration(run.durationMs)
  return ''
})

const headText = computed(() => {
  if (props.run?.running === true) return '正在执行请求'
  return '已完成'
})

function stepIcon(step: RunStepView): string {
  if (step.kind === 'reasoning') return 'sparkle'
  if (step.kind === 'note') return 'info'
  return 'terminal'
}

const hasSteps = computed(() => (props.run?.steps.length ?? 0) > 0)
/** 整轮结束后，个别工具事件可能没收到结果（桥只按事件流归一），不能再转圈。 */
const isRunning = computed(() => props.run?.running === true)

/** 最近一步：优先找仍在执行的步骤，都结束了就取最后一条动作。 */
const latestStep = computed<RunStepView | null>(() => {
  const steps = props.run?.steps ?? []
  if (steps.length === 0) return null
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (steps[index].status === 'running') return steps[index]
  }
  return steps[steps.length - 1] ?? null
})

/** 折叠态第二行：正在执行的动作，展开前就能看到当前在做什么。 */
const actionText = computed<string>(() => {
  const step = latestStep.value
  if (!isRunning.value || step === null) return ''
  const summary = (step.summary || '').trim()
  if (step.kind === 'reasoning') return summary !== '' ? `思考 ${summary}` : '思考中'
  return summary !== '' ? `${step.label} · ${summary}` : step.label
})

function toggle(): void {
  if (!hasSteps.value) return
  expanded.value = !expanded.value
  if (!expanded.value) openStepKey.value = ''
}

function stepExpandable(step: RunStepView): boolean {
  return Boolean(step.detail || step.command || (step.imageRefs && step.imageRefs.length > 0))
}

function toggleStep(step: RunStepView): void {
  if (!stepExpandable(step)) return
  openStepKey.value = openStepKey.value === step.key ? '' : step.key
}
</script>

<template>
  <view v-if="run" class="cw-run">
    <view
      class="cw-run-head"
      :class="{ 'is-expandable': hasSteps }"
      role="button"
      :aria-expanded="hasSteps ? expanded : undefined"
      aria-label="展开或收起执行过程"
      @tap="toggle"
    >
      <view class="cw-run-head-top">
        <view v-if="run.running" class="cw-run-pulse" aria-hidden="true" />
        <AppIcon
          v-else
          class="cw-run-done-icon"
          name="check"
          :size="12"
          :stroke-width="2.2"
          tone="faint"
        />
        <text class="cw-run-title">{{ headText }}</text>
        <text v-if="!run.running && durationText" class="cw-run-time">，用时 {{ durationText }}</text>
        <AppIcon
          v-if="hasSteps"
          class="cw-run-chevron"
          :name="expanded ? 'chevron-up' : 'chevron-down'"
          :size="12"
          :stroke-width="2"
          tone="faint"
        />
      </view>
      <text v-if="actionText" class="cw-run-action">{{ actionText }}</text>
      <!-- 运行中的第三行：模型回复的生成状态和计时。 -->
      <text v-if="isRunning" class="cw-run-generating">
        正在生成<text v-if="durationText">，用时 {{ durationText }}</text>
      </text>
    </view>

    <view v-if="expanded && hasSteps" class="cw-run-steps">
      <view v-for="step in run.steps" :key="step.key" class="cw-run-step-wrap">
        <view
          class="cw-run-step"
          :class="{ 'is-tappable': stepExpandable(step) }"
          role="button"
          :aria-label="stepExpandable(step) ? '展开或收起这一步' : undefined"
          @tap="toggleStep(step)"
        >
          <view class="cw-run-state" :class="`is-${step.status}`">
            <view v-if="step.status === 'running' && isRunning" class="cw-run-spinner" aria-hidden="true" />
            <AppIcon
              v-else-if="step.kind === 'reasoning' || step.kind === 'note'"
              :name="stepIcon(step)"
              :size="12"
              :stroke-width="2"
              tone="muted"
            />
            <AppIcon
              v-else
              name="check"
              :size="11"
              :stroke-width="2.2"
              :tone="step.status === 'error' ? 'red' : 'success'"
            />
          </view>
          <text class="cw-run-step-label">{{ step.label }}</text>
          <text class="cw-run-step-summary">{{ step.summary }}</text>
          <AppIcon
            v-if="stepExpandable(step)"
            class="cw-run-step-chevron"
            :name="openStepKey === step.key ? 'chevron-up' : 'chevron-down'"
            :size="11"
            :stroke-width="2"
            tone="faint"
          />
        </view>
        <view v-if="openStepKey === step.key" class="cw-run-detail">
          <text v-if="step.command" class="cw-run-command">{{ step.command }}</text>
          <ChatMarkdown v-if="step.detail" :text="step.detail" />
          <view v-if="step.imageRefs && step.imageRefs.length" class="cw-run-images">
            <image
              v-for="ref in step.imageRefs"
              :key="ref.attachmentId"
              class="cw-run-image"
              :src="props.imageSrc?.[ref.attachmentId] || ''"
              mode="widthFix"
            />
          </view>
        </view>
      </view>
    </view>

    <view v-if="changes && changes.total > 0" class="cw-changes">
      <view class="cw-changes-head" role="button" @tap="changesOpen = !changesOpen">
        <AppIcon name="git" :size="13" :stroke-width="1.9" tone="muted" />
        <text class="cw-changes-title">改动 {{ changes.total }} 个文件</text>
        <text class="cw-changes-stat">+{{ changes.added }} −{{ changes.deleted }}</text>
        <AppIcon
          class="cw-changes-chevron"
          :name="changesOpen ? 'chevron-up' : 'chevron-down'"
          :size="11"
          :stroke-width="2"
          tone="faint"
        />
      </view>
      <scroll-view v-if="changesOpen" scroll-y class="cw-changes-list">
        <view v-for="file in changes.files" :key="file.path" class="cw-changes-row">
          <text class="cw-changes-path">{{ file.display }}</text>
          <text v-if="file.binary" class="cw-changes-counts">二进制</text>
          <text v-else-if="file.oversized" class="cw-changes-counts">过大</text>
          <text v-else class="cw-changes-counts">+{{ file.added }} −{{ file.deleted }}</text>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-run {
  margin: 6rpx 0 14rpx;
}

/* 折叠态：第一行状态+用时，第二行最近动作；两行都限制在内容区宽度内。 */
.cw-run-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2rpx;
  min-height: 44rpx;
  max-width: 100%;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.cw-run-head-top {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  max-width: 100%;
}

.cw-run-action {
  max-width: 100%;
  padding-left: 20rpx;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-run-generating {
  max-width: 100%;
  padding-left: 20rpx;
  overflow: hidden;
  color: var(--faint);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.cw-run-head.is-expandable:active {
  opacity: 0.65;
}

.cw-run-pulse {
  width: 12rpx;
  height: 12rpx;
  flex: none;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 5rpx rgba(11, 99, 240, 0.12);
  animation: cw-run-pulse 1.4s ease-in-out infinite;
}

.cw-run-done-icon {
  flex: none;
}

.cw-run-title {
  flex: none;
  color: var(--muted);
  font-weight: 600;
}

.cw-run-time {
  min-width: 0;
  overflow: hidden;
  color: var(--faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-run-chevron {
  flex: none;
  margin-left: 2rpx;
}

.cw-changes {
  margin: 4rpx 0 12rpx;
  padding: 8rpx 14rpx;
  border-radius: 14rpx;
  background: rgba(15, 23, 42, 0.03);
}

.cw-changes-head {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-height: 44rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-changes-title {
  flex: none;
  color: var(--ink-2);
  font-weight: 600;
}

.cw-changes-stat {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-changes-chevron {
  flex: none;
}

.cw-changes-list {
  max-height: 360rpx;
  margin-top: 4rpx;
}

.cw-changes-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 6rpx 0;
  font-size: 20rpx;
}

.cw-changes-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-changes-counts {
  flex: none;
  color: var(--faint);
  font-variant-numeric: tabular-nums;
}
.cw-run-steps {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  margin: 6rpx 0 10rpx;
  padding: 8rpx 14rpx;
  border-radius: 16rpx;
  background: rgba(15, 23, 42, 0.035);
}

.cw-run-step-wrap {
  min-width: 0;
}

.cw-run-step {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-height: 44rpx;
  padding: 2rpx 0;
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-run-step.is-tappable:active {
  opacity: 0.65;
}

.cw-run-state {
  width: 24rpx;
  height: 24rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cw-run-spinner {
  width: 12rpx;
  height: 12rpx;
  border: 2rpx solid rgba(11, 99, 240, 0.2);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: cw-run-spin 0.8s linear infinite;
}

.cw-run-step-label {
  flex: none;
  max-width: 30%;
  overflow: hidden;
  color: var(--ink-2);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-run-step-summary {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-run-step-chevron {
  flex: none;
}

/* 单条思考展开后仍用正文流，不再套一层卡片。 */
.cw-run-detail {
  margin: 2rpx 0 10rpx 34rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.7;
}

.cw-run-command {
  display: block;
  max-height: 320rpx;
  overflow: auto;
  margin: 0 0 10rpx;
  padding: 12rpx 14rpx;
  border-radius: 10rpx;
  background: rgba(15, 23, 42, 0.06);
  color: var(--ink-2);
  font-family: var(--mono, monospace);
  font-size: 22rpx;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}

.cw-run-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 10rpx;
}

.cw-run-image {
  width: 240rpx;
  max-width: 100%;
  border-radius: 12rpx;
  background: var(--surface-2);
}
.cw-run-detail :deep(p) {
  margin: 0 0 10rpx;
}

.cw-run-detail :deep(p:last-child) {
  margin-bottom: 0;
}

@keyframes cw-run-pulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }

  50% {
    transform: scale(0.78);
    opacity: 0.55;
  }
}

@keyframes cw-run-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cw-run-pulse,
  .cw-run-spinner {
    animation: none;
  }
}
</style>