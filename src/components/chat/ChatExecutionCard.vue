<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

interface ExecutionStep {
  key: string
  label: string
  status: 'running' | 'ok' | 'error'
  meta?: string
}

const props = defineProps<{
  steps: ExecutionStep[]
  startedAt: number | null
}>()

const emit = defineEmits<{
  'update:expanded': [value: boolean]
}>()

const expanded = ref(false)

function toggleExpanded(): void {
  expanded.value = !expanded.value
  emit('update:expanded', expanded.value)
}
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
  timer = null
})

const currentStep = computed(() => {
  const running = [...props.steps].reverse().find((step) => step.status === 'running')
  return running ?? props.steps[props.steps.length - 1]
})

const title = computed(() => {
  if (currentStep.value) return currentStep.value.label
  return '正在分析请求'
})

const meta = computed(() => currentStep.value?.meta ?? '')

const elapsed = computed(() => {
  if (props.startedAt === null) return ''
  const seconds = Math.max(0, Math.floor((now.value - props.startedAt) / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
})
</script>

<template>
  <view class="cw-execution-card">
    <view
      class="cw-execution-head"
      role="button"
      :aria-expanded="expanded"
      aria-label="展开或收起执行步骤"
      @tap="toggleExpanded"
    >
      <view class="cw-execution-pulse" aria-hidden="true" />
      <view class="cw-execution-copy">
        <view class="cw-execution-title-row">
          <text class="cw-execution-title">{{ title }}</text>
          <text v-if="elapsed" class="cw-execution-time">{{ elapsed }}</text>
        </view>
        <text v-if="meta" class="cw-execution-meta">{{ meta }}</text>
      </view>
      <AppIcon
        :name="expanded ? 'chevron-up' : 'chevron-down'"
        :size="13"
        :stroke-width="2"
        tone="faint"
      />
    </view>
    <view v-if="expanded && steps.length > 0" class="cw-execution-steps">
      <view v-for="step in steps" :key="step.key" class="cw-execution-step">
        <view class="cw-execution-state" :class="`is-${step.status}`">
          <view v-if="step.status === 'running'" class="cw-execution-spinner" aria-hidden="true" />
          <AppIcon
            v-else
            :name="step.status === 'error' ? 'x' : 'check'"
            :size="11"
            :stroke-width="2.2"
            :tone="step.status === 'error' ? 'red' : 'success'"
          />
        </view>
        <text class="cw-execution-step-label">{{ step.label }}</text>
        <text v-if="step.meta" class="cw-execution-step-meta">{{ step.meta }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-execution-card {
  pointer-events: auto;
  border: 1rpx solid rgba(11, 99, 240, 0.14);
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.97);
  box-shadow: 0 12rpx 34rpx rgba(15, 23, 42, 0.12);
  overflow: hidden;
}

.cw-execution-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 64rpx;
  padding: 12rpx 18rpx;
}

.cw-execution-head:active {
  opacity: 0.8;
}

.cw-execution-pulse {
  width: 14rpx;
  height: 14rpx;
  flex: none;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 6rpx rgba(11, 99, 240, 0.12);
  animation: cw-execution-pulse 1.4s ease-in-out infinite;
}

.cw-execution-copy {
  flex: 1;
  min-width: 0;
}

.cw-execution-title-row {
  display: flex;
  align-items: baseline;
  gap: 8rpx;
  min-width: 0;
}

.cw-execution-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-execution-time {
  flex: none;
  color: var(--faint);
  font-size: 10px;
}

.cw-execution-meta {
  display: block;
  margin-top: 2rpx;
  overflow: hidden;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 10px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-execution-steps {
  max-height: 280rpx;
  overflow-y: auto;
  padding: 2rpx 18rpx 12rpx;
  border-top: 1rpx solid var(--line);
}

.cw-execution-step {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-height: 44rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-execution-state {
  width: 22rpx;
  height: 22rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cw-execution-spinner {
  width: 14rpx;
  height: 14rpx;
  border: 2rpx solid rgba(11, 99, 240, 0.2);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: cw-execution-spin 0.8s linear infinite;
}

.cw-execution-step-label {
  flex: none;
  max-width: 58%;
  overflow: hidden;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-execution-step-meta {
  min-width: 0;
  overflow: hidden;
  color: var(--faint);
  font-family: var(--mono);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@keyframes cw-execution-pulse {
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

@keyframes cw-execution-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cw-execution-pulse,
  .cw-execution-spinner {
    animation: none;
  }
}
</style>
