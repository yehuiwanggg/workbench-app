<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import { cancelQueuedTask, listQueuedTasks, type QueuedTask } from '@/api/queued-tasks'
import { useAppearance } from '@/services/appearance'
import { listBindings } from '@/services/bindings'
import { workbenchLabel } from '@/services/workbench-alias'
import { errorText } from '@/services/workbench-connection'
import { formatScheduleTime } from '@/utils/schedule'
import { canCancelQueuedTask, queuedTaskStatusLabel, queuedTaskTitle } from '@/utils/queued-task'

const { themeClass, fontClass } = useAppearance()

const tasks = ref<QueuedTask[]>([])
const loading = ref(true)
const error = ref('')
const busyId = ref('')

const activeCount = computed(() => tasks.value.filter((task) => task.status === 'queued' || task.status === 'claimed').length)

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

function workbenchNameOf(id: string): string {
  const binding = listBindings().find((item) => item.id === id)
  return binding ? workbenchLabel(binding.id, binding.name) : '工作台'
}

function sessionLabel(sessionId: string): string {
  const short = sessionId.replace(/^session-/, '')
  return short === '' ? '未知会话' : `会话 ${short.slice(0, 8)}`
}

function expiresText(task: QueuedTask): string {
  const stamp = Date.parse(task.expiresAt)
  if (!Number.isFinite(stamp)) return ''
  if (task.status === 'queued') return `过期：${formatScheduleTime(stamp)}`
  return ''
}

onLoad(() => {
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    tasks.value = await listQueuedTasks()
  } catch (cause) {
    error.value = errorText(cause, '加载离线任务失败')
  } finally {
    loading.value = false
  }
}

function confirmCancel(task: QueuedTask): void {
  if (busyId.value !== '' || !canCancelQueuedTask(task.status)) return
  uni.showModal({
    title: '取消离线任务',
    content: `取消「${queuedTaskTitle(task)}」？电脑上线后不会再执行。`,
    confirmText: '取消任务',
    cancelText: '保留',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busyId.value = task.id
      try {
        await cancelQueuedTask(task.id)
        toast('已取消')
        await load()
      } catch (cause) {
        toast(errorText(cause, '取消失败'))
      } finally {
        busyId.value = ''
      }
    },
  })
}
</script>

<template>
  <view class="qt-page" :class="[themeClass, fontClass]">
    <view class="qt-head">
      <view class="qt-head-copy">
        <text class="qt-eyebrow">离线与自动化</text>
        <text class="qt-title">离线任务队列</text>
        <text class="qt-sub">{{ activeCount }} 个进行中 · 电脑上线后按顺序执行一次</text>
      </view>
      <view class="pw-icon-btn is-surface" role="button" aria-label="刷新离线任务" @tap="load">
        <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view v-if="loading" class="qt-empty">正在读取离线任务…</view>
    <view v-else-if="error" class="qt-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost qt-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="tasks.length === 0" class="qt-empty">
      <text>还没有离线任务</text>
      <text class="qt-empty-hint">电脑离线时在会话里发送消息，会自动排到这里，等电脑上线后执行一次。</text>
    </view>
    <view v-else class="qt-list">
      <view v-for="task in tasks" :key="task.id" class="qt-item">
        <view class="qt-item-head">
          <text class="qt-item-title">{{ queuedTaskTitle(task) }}</text>
          <text class="qt-status" :class="`is-${task.status}`">{{ queuedTaskStatusLabel(task.status) }}</text>
        </view>
        <text class="qt-item-prompt">{{ task.prompt }}</text>
        <text class="qt-item-meta">
          {{ workbenchNameOf(task.workbenchId) }} · {{ sessionLabel(task.sessionId) }}
          <template v-if="expiresText(task)"> · {{ expiresText(task) }}</template>
        </text>
        <text v-if="task.status === 'failed' && task.error" class="qt-item-error">失败原因：{{ task.error }}</text>
        <view v-if="canCancelQueuedTask(task.status)" class="qt-actions">
          <view
            class="qt-action is-danger"
            :class="{ 'is-disabled': busyId === task.id }"
            role="button"
            @tap="confirmCancel(task)"
          >
            {{ busyId === task.id ? '取消中…' : '取消任务' }}
          </view>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.qt-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.qt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.qt-head-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.qt-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.qt-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.qt-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.qt-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.qt-item {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.qt-item-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.qt-item-title {
  flex: 1;
  min-width: 0;
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow-wrap: anywhere;
}

.qt-status {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
}

.qt-status.is-queued {
  background: var(--primary-soft);
  color: var(--primary);
}

.qt-status.is-claimed {
  background: var(--warm-soft);
  color: var(--warm-ink);
}

.qt-status.is-done {
  background: var(--success-soft);
  color: var(--success);
}

.qt-status.is-failed {
  background: var(--red-soft);
  color: var(--red);
}

.qt-item-prompt {
  color: var(--ink-2);
  font-size: var(--text-sm);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.qt-item-meta {
  color: var(--muted);
  font-size: var(--text-xs);
}

.qt-item-error {
  color: var(--red);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.qt-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 4rpx;
}

.qt-action {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 16rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.qt-action.is-danger {
  border-color: rgba(220, 38, 38, 0.25);
  background: var(--red-soft);
  color: var(--red);
}

.qt-action.is-disabled {
  opacity: 0.5;
}

.qt-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
  padding: 80rpx 24rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  text-align: center;
}

.qt-empty-hint {
  max-width: 560rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.qt-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
