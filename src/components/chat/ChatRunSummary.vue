<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { formatExecutionDuration, type ExecutionStep } from '@/components/chat/execution-types'

const props = defineProps<{
  durationMs: number
  steps: ExecutionStep[]
}>()

const expanded = ref(false)
const durationText = computed(() => formatExecutionDuration(props.durationMs))
</script>

<template>
  <view class="cw-run-summary">
    <view
      class="cw-run-summary-head"
      :class="{ 'is-expandable': steps.length > 0 }"
      role="button"
      :aria-expanded="steps.length > 0 ? expanded : undefined"
      :aria-label="steps.length > 0 ? '展开或收起执行步骤' : '本轮已完成'"
      @tap="steps.length > 0 && (expanded = !expanded)"
    >
      <text class="cw-run-summary-title">已完成</text>
      <text class="cw-run-summary-time">，用时 {{ durationText }}</text>
      <AppIcon
        v-if="steps.length > 0"
        class="cw-run-summary-chevron"
        :name="expanded ? 'chevron-up' : 'chevron-down'"
        :size="12"
        :stroke-width="2"
        tone="faint"
      />
    </view>
    <view v-if="expanded && steps.length > 0" class="cw-run-summary-steps">
      <view v-for="step in steps" :key="step.key" class="cw-run-summary-step">
        <view class="cw-run-summary-state" :class="`is-${step.status}`">
          <view v-if="step.status === 'running'" class="cw-run-summary-spinner" aria-hidden="true" />
          <AppIcon
            v-else
            :name="step.status === 'error' ? 'x' : 'check'"
            :size="10"
            :stroke-width="2.2"
            :tone="step.status === 'error' ? 'red' : 'success'"
          />
        </view>
        <text class="cw-run-summary-step-label">{{ step.label }}</text>
        <text v-if="step.meta" class="cw-run-summary-step-meta">{{ step.meta }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-run-summary {
  margin: 0 0 8rpx;
}

.cw-run-summary-head {
  display: inline-flex;
  align-items: center;
  gap: 2rpx;
  min-height: 44rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.cw-run-summary-head.is-expandable:active {
  opacity: 0.65;
}

.cw-run-summary-title {
  color: var(--muted);
}

.cw-run-summary-time {
  color: var(--faint);
}

.cw-run-summary-chevron {
  margin-left: 4rpx;
}

.cw-run-summary-steps {
  margin: 4rpx 0 10rpx;
  padding: 10rpx 16rpx;
  border-radius: 14rpx;
  background: rgba(15, 23, 42, 0.035);
}

.cw-run-summary-step {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-height: 38rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-run-summary-state {
  width: 22rpx;
  height: 22rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cw-run-summary-state.is-running .cw-run-summary-spinner {
  width: 12rpx;
  height: 12rpx;
  border: 2rpx solid rgba(11, 99, 240, 0.2);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: cw-run-summary-spin 0.8s linear infinite;
}

.cw-run-summary-step-label {
  flex: none;
}

.cw-run-summary-step-meta {
  min-width: 0;
  overflow: hidden;
  color: var(--faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

@keyframes cw-run-summary-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
