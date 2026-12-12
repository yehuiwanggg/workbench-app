<script setup lang="ts">
/**
 * 会话页底部任务条：展示当前会话正在跑的子代理任务。
 * 只读状态，不做单卡停止和子会话跳转；任务结束由父页面重新拉取后自动消失。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { GatewayTask } from '@/api/gateway'
import { formatExecutionDuration } from '@/components/chat/execution-types'

const props = defineProps<{ tasks: GatewayTask[] }>()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

function syncTimer(): void {
  if (props.tasks.length === 0) {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    return
  }
  now.value = Date.now()
  if (timer === null) timer = setInterval(() => (now.value = Date.now()), 1000)
}

syncTimer()
watch(() => props.tasks.length, syncTimer)
onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
  timer = null
})

const cards = computed(() =>
  props.tasks.map((task) => {
    const startedAt = task.createdAt > 0 ? task.createdAt : task.updatedAt
    return {
      id: task.id,
      title: task.title,
      elapsed: formatExecutionDuration(Math.max(0, now.value - startedAt)),
    }
  }),
)
</script>

<template>
  <scroll-view v-if="cards.length > 0" class="cw-task-strip" scroll-x :show-scrollbar="false">
    <view v-for="card in cards" :key="card.id" class="cw-task-card">
      <view class="cw-task-dot" aria-hidden="true" />
      <text class="cw-task-title">{{ card.title }}</text>
      <text class="cw-task-time">{{ card.elapsed }}</text>
    </view>
  </scroll-view>
</template>

<style scoped lang="scss">
.cw-task-strip {
  flex: none;
  width: 100%;
  padding: 10rpx 24rpx 6rpx;
  white-space: nowrap;
  box-sizing: border-box;
}

.cw-task-card {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  max-width: 560rpx;
  margin-right: 14rpx;
  padding: 12rpx 20rpx;
  border-radius: 999rpx;
  border: 1rpx solid rgba(11, 99, 240, 0.18);
  background: #ffffff;
  vertical-align: middle;
}

.cw-task-dot {
  flex: none;
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: var(--primary, #0b63f0);
}

.cw-task-title {
  max-width: 380rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 22rpx;
  color: #1f2a44;
}

.cw-task-time {
  flex: none;
  font-size: 20rpx;
  color: #6b7a99;
  font-variant-numeric: tabular-nums;
}
</style>