<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import {
  createGatewaySchedule,
  deleteGatewaySchedule,
  listGatewaySchedules,
  updateGatewaySchedule,
  type GatewaySchedule,
  type GatewayScheduleKind,
} from '@/api/gateway'
import { useAppearance } from '@/services/appearance'
import { errorText } from '@/services/workbench-connection'
import {
  SCHEDULE_KIND_LABELS,
  WEEKDAY_LABELS,
  describeSchedule,
  formatScheduleTime,
  scheduleStatusText,
} from '@/utils/schedule'

const { themeClass, fontClass } = useAppearance()

const sessionId = ref('')
const sessionTitle = ref('会话')
const schedules = ref<GatewaySchedule[]>([])
const loading = ref(true)
const error = ref('')
const saving = ref(false)
const busyId = ref('')

const prompt = ref('')
const kind = ref<GatewayScheduleKind>('daily')
const time = ref('09:00')
const weekday = ref(1)
const everyMinutes = ref(60)
const delayMinutes = ref(10)

const kindOptions: Array<{ id: GatewayScheduleKind; label: string }> = (
  ['daily', 'weekly', 'interval', 'once'] as GatewayScheduleKind[]
).map((id) => ({ id, label: SCHEDULE_KIND_LABELS[id] }))

const visible = computed(() =>
  schedules.value.filter((item) => sessionId.value === '' || item.sessionId === sessionId.value),
)

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  sessionId.value = raw?.sessionId ? decodeURIComponent(String(raw.sessionId)) : ''
  sessionTitle.value = raw?.title ? decodeURIComponent(String(raw.title)) : '会话'
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    schedules.value = await listGatewaySchedules()
  } catch (cause) {
    error.value = errorText(cause, '加载定时任务失败')
  } finally {
    loading.value = false
  }
}

function onTimeChange(event: Event): void {
  const value = (event as unknown as { detail?: { value?: string } }).detail?.value
  if (typeof value === 'string' && value !== '') time.value = value
}

function onWeekdayChange(event: Event): void {
  const value = Number((event as unknown as { detail?: { value?: string | number } }).detail?.value)
  if (Number.isInteger(value) && value >= 0 && value <= 6) weekday.value = value
}

async function submit(): Promise<void> {
  if (saving.value) return
  const text = prompt.value.trim()
  if (text === '') {
    toast('先写要定时发送的内容')
    return
  }
  if (sessionId.value === '') {
    toast('缺少目标会话')
    return
  }
  saving.value = true
  try {
    const input: Parameters<typeof createGatewaySchedule>[0] = {
      sessionId: sessionId.value,
      prompt: text,
      kind: kind.value,
    }
    if (kind.value === 'daily' || kind.value === 'weekly') input.time = time.value
    if (kind.value === 'weekly') input.weekday = weekday.value
    if (kind.value === 'interval') input.everyMinutes = Number(everyMinutes.value)
    if (kind.value === 'once') input.delayMinutes = Number(delayMinutes.value)
    await createGatewaySchedule(input)
    prompt.value = ''
    toast('已创建定时任务')
    await load()
  } catch (cause) {
    toast(errorText(cause, '创建失败'))
  } finally {
    saving.value = false
  }
}

async function act(item: GatewaySchedule, action: 'pause' | 'resume' | 'run'): Promise<void> {
  if (busyId.value !== '') return
  busyId.value = item.id
  try {
    await updateGatewaySchedule(item.id, action)
    toast(action === 'pause' ? '已暂停' : action === 'resume' ? '已恢复' : '已执行')
    await load()
  } catch (cause) {
    toast(errorText(cause, '操作失败'))
  } finally {
    busyId.value = ''
  }
}

function remove(item: GatewaySchedule): void {
  if (busyId.value !== '') return
  uni.showModal({
    title: '删除定时任务',
    content: `删除「${item.title}」？`,
    confirmText: '删除',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busyId.value = item.id
      try {
        await deleteGatewaySchedule(item.id)
        toast('已删除')
        await load()
      } catch (cause) {
        toast(errorText(cause, '删除失败'))
      } finally {
        busyId.value = ''
      }
    },
  })
}
</script>

<template>
  <view class="schedule-page" :class="[themeClass, fontClass]">
    <view class="schedule-head">
      <view class="schedule-head-copy">
        <text class="schedule-eyebrow">自动化</text>
        <text class="schedule-title">定时任务</text>
        <text class="schedule-sub">目标会话：{{ sessionTitle }}</text>
      </view>
      <view class="pw-icon-btn is-surface" role="button" aria-label="刷新定时任务" @tap="load">
        <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view class="schedule-card">
      <text class="schedule-card-title">新建定时任务</text>
      <textarea
        v-model="prompt"
        class="schedule-input"
        :maxlength="4000"
        placeholder="要定时发送到会话的内容，例如：检查今天的构建与测试结果，写一份简短日报"
        :show-confirm-bar="false"
      />
      <view class="schedule-kinds">
        <view
          v-for="item in kindOptions"
          :key="item.id"
          class="schedule-kind"
          :class="{ 'is-active': kind === item.id }"
          role="button"
          @tap="kind = item.id"
        >
          {{ item.label }}
        </view>
      </view>
      <view v-if="kind === 'daily' || kind === 'weekly'" class="schedule-row">
        <text class="schedule-label">时间</text>
        <picker mode="time" :value="time" @change="onTimeChange">
          <view class="schedule-picker">{{ time }}</view>
        </picker>
      </view>
      <view v-if="kind === 'weekly'" class="schedule-row">
        <text class="schedule-label">星期</text>
        <picker mode="selector" :range="WEEKDAY_LABELS" :value="weekday" @change="onWeekdayChange">
          <view class="schedule-picker">{{ WEEKDAY_LABELS[weekday] }}</view>
        </picker>
      </view>
      <view v-if="kind === 'interval'" class="schedule-row">
        <text class="schedule-label">间隔</text>
        <input v-model="everyMinutes" class="schedule-number" type="number" />
        <text class="schedule-unit">分钟（至少 5 分钟）</text>
      </view>
      <view v-if="kind === 'once'" class="schedule-row">
        <text class="schedule-label">延迟</text>
        <input v-model="delayMinutes" class="schedule-number" type="number" />
        <text class="schedule-unit">分钟后执行一次</text>
      </view>
      <view class="pw-btn is-primary schedule-save" :class="{ 'is-disabled': saving }" role="button" @tap="submit">
        {{ saving ? '创建中…' : '创建定时任务' }}
      </view>
    </view>

    <view class="schedule-section-head">
      <text class="schedule-section-title">本会话的任务</text>
      <text class="schedule-section-count">{{ visible.length }}</text>
    </view>

    <view v-if="loading" class="schedule-empty">正在读取定时任务…</view>
    <view v-else-if="error" class="schedule-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost schedule-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="visible.length === 0" class="schedule-empty">还没有定时任务</view>
    <view v-else class="schedule-list">
      <view v-for="item in visible" :key="item.id" class="schedule-item">
        <view class="schedule-item-head">
          <text class="schedule-item-title">{{ item.title }}</text>
          <text class="schedule-item-kind">{{ describeSchedule(item) }}</text>
        </view>
        <text class="schedule-item-prompt">{{ item.prompt }}</text>
        <text class="schedule-item-meta">
          {{ item.enabled ? `下次：${formatScheduleTime(item.nextRunAt)}` : '已暂停' }} ·
          {{ scheduleStatusText(item) }}
        </text>
        <view class="schedule-actions">
          <view
            class="schedule-action"
            role="button"
            @tap="act(item, item.enabled ? 'pause' : 'resume')"
          >
            {{ item.enabled ? '暂停' : '恢复' }}
          </view>
          <view class="schedule-action" role="button" @tap="act(item, 'run')">立即执行</view>
          <view class="schedule-action is-danger" role="button" @tap="remove(item)">删除</view>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.schedule-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.schedule-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.schedule-head-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.schedule-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.schedule-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.schedule-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.schedule-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 26rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.schedule-card-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.schedule-input {
  width: 100%;
  min-height: 180rpx;
  padding: 18rpx 20rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
  line-height: 1.6;
}

.schedule-kinds {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.schedule-kind {
  min-height: 64rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 26rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-sm);
}

.schedule-kind.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.schedule-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.schedule-label {
  flex: none;
  color: var(--muted);
  font-size: var(--text-sm);
}

.schedule-picker {
  min-height: 68rpx;
  display: flex;
  align-items: center;
  padding: 0 24rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 18rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 600;
}

.schedule-number {
  width: 140rpx;
  height: 68rpx;
  padding: 0 18rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 18rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
}

.schedule-unit {
  color: var(--muted);
  font-size: var(--text-xs);
}

.schedule-save {
  min-height: 84rpx;
  font-size: var(--text-base);
}

.schedule-save.is-disabled {
  opacity: 0.5;
}

.schedule-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 32rpx 4rpx 14rpx;
}

.schedule-section-title {
  color: var(--ink-2);
  font-size: var(--text-sm);
  font-weight: 650;
}

.schedule-section-count {
  color: var(--muted);
  font-size: var(--text-xs);
}

.schedule-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.schedule-item {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.schedule-item-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.schedule-item-title {
  flex: 1;
  min-width: 0;
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.schedule-item-kind {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: var(--text-xs);
}

.schedule-item-prompt {
  color: var(--ink-2);
  font-size: var(--text-sm);
  line-height: 1.55;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.schedule-item-meta {
  color: var(--muted);
  font-size: var(--text-xs);
}

.schedule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 6rpx;
}

.schedule-action {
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

.schedule-action.is-danger {
  border-color: rgba(220, 38, 38, 0.25);
  background: var(--red-soft);
  color: var(--red);
}

.schedule-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 60rpx 20rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.schedule-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
