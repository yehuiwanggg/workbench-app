<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { listGatewaySessions, type GatewaySession } from '@/api/gateway'
import { currentBinding, listBindings, setCurrentBinding, type WorkbenchBinding } from '@/services/bindings'
import { resetConnectionCache, probeWorkbenchConnection } from '@/services/connection-status'
import { listBoundWorkbenches, type BoundWorkbenchRow } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { describeConnectionError } from '@/services/workbench-connection'
import { projectName } from '@/utils/project-name'
import { relativeTime } from '@/utils/format'
import { buildHomeOverview } from '@/utils/home-overview'
import { useAttentionCenter } from '@/stores/attentions'
import { useTaskFeed } from '@/stores/task-feed'
import { isActiveState, isFinishedState, isWaitingState, taskStateLabel } from '@/utils/task-feed'
import type { RemoteTask } from '@/api/tasks'
import { loadSessionListCache, saveSessionListCache } from '@/services/offline-cache'
import type { TabKey } from '@/types/navigation'
import { listMyWorkItems, type MyWorkItem } from '@/api/work-items'
import { activeMyWorkItems, workItemStatusLabel } from '@/utils/work-item'
import { useSession } from '@/stores/session'

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{
  navigate: [tab: TabKey]
  openSession: [id: string]
}>()

const sessions = ref<GatewaySession[]>([])
const loading = ref(true)
const refreshing = ref(false)
const loadedOnce = ref(false)
const error = ref('')
const connected = ref(false)
const workbenchName = ref('本机工作台')
const bindings = ref<WorkbenchBinding[]>([])
const devices = ref<BoundWorkbenchRow[]>([])
const currentId = ref(currentBinding()?.id ?? '')
const offlineAt = ref(0)
const { pending } = useAttentionCenter()
const { tasks: remoteTasks, loaded: remoteLoaded, refresh: refreshRemoteTasks } = useTaskFeed()
const session = useSession()
const myWorkItems = ref<MyWorkItem[]>([])

let loadToken = 0
let deviceToken = 0

const overview = computed(() => buildHomeOverview(sessions.value, pending.value))
// 服务端任务流可用时优先用它（跨工作台）；未升级/离线时退回当前工作台的会话推导。
const useRemoteTasks = computed(() => remoteLoaded.value && remoteTasks.value.length > 0)

function workbenchNameOf(id: string): string {
  const binding = bindings.value.find((item) => item.id === id) ?? listBindings().find((item) => item.id === id)
  return binding ? workbenchLabel(binding.id, binding.name) : '其他工作台'
}

function taskStamp(task: RemoteTask): number {
  const value = Date.parse(task.updatedAt)
  return Number.isFinite(value) ? value : 0
}

const running = computed(() => {
  if (useRemoteTasks.value) {
    return remoteTasks.value
      .filter((task) => isActiveState(task.state))
      .map((task) => ({
        id: task.taskId,
        sessionId: task.sessionId,
        workbenchId: task.workbenchId,
        title: task.title || '未命名任务',
        project: `${workbenchNameOf(task.workbenchId)} · ${projectName(task.project)}`,
        stamp: taskStamp(task),
      }))
  }
  return overview.value.running.map((item) => ({
    id: item.id,
    sessionId: item.id,
    workbenchId: currentId.value,
    title: item.title,
    project: projectName(item.cwd),
    stamp: item.stamp,
  }))
})

const recent = computed(() => {
  if (useRemoteTasks.value) {
    return remoteTasks.value
      .filter((task) => isFinishedState(task.state))
      .slice(0, 5)
      .map((task) => ({
        id: task.taskId,
        sessionId: task.sessionId,
        workbenchId: task.workbenchId,
        title: task.title || '未命名任务',
        project: `${workbenchNameOf(task.workbenchId)} · ${projectName(task.project)} · ${taskStateLabel(task.state)}`,
        stamp: taskStamp(task),
      }))
  }
  return overview.value.recent.map((item) => ({
    id: item.id,
    sessionId: item.id,
    workbenchId: currentId.value,
    title: item.title,
    project: projectName(item.cwd),
    stamp: item.stamp,
  }))
})

const pendingRows = computed(() => {
  if (useRemoteTasks.value) {
    return remoteTasks.value
      .filter((task) => isWaitingState(task.state))
      .map((task) => ({
        id: `${task.workbenchId}:${task.taskId}`,
        kind: task.state === 'waiting_input' ? 'question' as const : 'approval' as const,
        sessionId: task.sessionId,
        workbenchId: task.workbenchId,
        sessionTitle: `${workbenchNameOf(task.workbenchId)} · ${task.title || '任务'}`,
        title: taskStateLabel(task.state),
        detail: task.summary || task.title,
        createdAt: taskStamp(task),
      }))
  }
  return overview.value.pending.map((item) => ({ ...item, workbenchId: currentId.value }))
})

function stampText(stamp: number): string {
  if (!stamp) return ''
  return relativeTime(new Date(stamp).toISOString())
}

function fallbackWorkbenchName(): string {
  const binding = currentBinding()
  return binding ? workbenchLabel(binding.id, binding.name) : '本机工作台'
}

onMounted(() => {
  if (props.active) void load()
})

watch(() => props.active, (active) => {
  if (active) void load()
})

async function load(): Promise<void> {
  const token = ++loadToken
  const bindingId = currentBinding()?.id ?? ''
  currentId.value = bindingId
  bindings.value = listBindings()
  workbenchName.value = fallbackWorkbenchName()
  if (!loadedOnce.value) loading.value = true
  else refreshing.value = true
  error.value = ''
  void refreshRemoteTasks()
  void loadMyWorkItems()
  try {
    const [connection, list] = await Promise.all([
      probeWorkbenchConnection(),
      listGatewaySessions(),
    ])
    if (token !== loadToken) return
    connected.value = connection.online
    workbenchName.value = workbenchLabel(connection.id, connection.name, bindingId)
    sessions.value = list
    offlineAt.value = 0
    saveSessionListCache(bindingId, list)
    loadedOnce.value = true
    void loadDevices()
  } catch (cause) {
    if (token !== loadToken) return
    connected.value = false
    const cached = sessions.value.length === 0 ? loadSessionListCache(bindingId) : null
    if (cached) {
      sessions.value = cached.items
      offlineAt.value = cached.savedAt
      loadedOnce.value = true
      error.value = ''
    } else {
      error.value = describeConnectionError(cause)
      if (!loadedOnce.value) loading.value = false
    }
  } finally {
    if (token === loadToken) {
      loading.value = false
      refreshing.value = false
    }
  }
}

async function loadMyWorkItems(): Promise<void> {
  if (!session.signedIn) {
    myWorkItems.value = []
    return
  }
  try {
    const items = await listMyWorkItems()
    myWorkItems.value = activeMyWorkItems(items)
  } catch {
    // 控制面未升级或离线时不影响首页其他区块。
  }
}

function openWorkItems(item: MyWorkItem): void {
  uni.navigateTo({
    url: `/pages/work-items/index?projectId=${encodeURIComponent(item.projectId)}&name=${encodeURIComponent(item.projectName || '项目')}`,
  })
}

async function loadDevices(): Promise<void> {
  const token = ++deviceToken
  try {
    const rows = await listBoundWorkbenches()
    if (token === deviceToken) devices.value = rows
  } catch {
    // 设备状态只是辅助信息，失败不影响首页其他区块。
  }
}

function switchDevice(id: string): void {
  if (id === currentId.value) return
  setCurrentBinding(id)
  resetConnectionCache()
  loadedOnce.value = false
  sessions.value = []
  devices.value = []
  void load()
}

function openTask(item: { sessionId: string; workbenchId: string }): void {
  if (item.sessionId === '') return
  if (item.workbenchId !== '' && item.workbenchId !== currentId.value) {
    const binding = listBindings().find((entry) => entry.id === item.workbenchId)
    if (!binding) {
      uni.showToast({ title: '这台工作台已不在本机绑定中', icon: 'none' })
      return
    }
    // 任务属于另一台电脑：先切当前绑定，再打开对应会话。
    setCurrentBinding(item.workbenchId)
    resetConnectionCache()
    currentId.value = item.workbenchId
  }
  emit('openSession', item.sessionId)
}

defineExpose({ refresh: load })
</script>

<template>
  <view class="pw-page with-tabbar home-page">
    <view class="pw-page-head">
      <view>
        <text class="pw-eyebrow">个人空间</text>
        <text class="pw-page-title home-title">首页</text>
      </view>
      <view
        class="pw-icon-btn is-surface"
        :class="{ 'is-spinning': refreshing }"
        role="button"
        aria-label="刷新首页"
        @tap="load"
      >
        <AppIcon name="refresh" :size="21" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view class="home-device-card" :class="{ 'is-offline': !connected }">
      <view class="home-device-main">
        <view class="home-device-icon">
          <AppIcon name="monitor" :size="22" tone="primary" />
        </view>
        <view class="home-device-copy">
          <text class="home-device-name">{{ workbenchName }}</text>
          <view class="home-device-state">
            <view class="dot" :class="connected ? 'dot-online' : 'dot-offline'" />
            <text>{{ connected ? '在线' : '未连接' }} · {{ bindings.length }} 台已绑定</text>
          </view>
        </view>
        <view class="pw-btn is-ghost home-device-btn" role="button" @tap="emit('navigate', 'workbenches')">
          管理
        </view>
      </view>
      <scroll-view v-if="devices.length > 1" class="home-device-list" scroll-x :show-scrollbar="false">
        <view class="home-device-track">
          <view
            v-for="item in devices"
            :key="item.binding.id"
            class="home-device-chip"
            :class="{ 'is-active': item.binding.id === currentId }"
            role="button"
            @tap="switchDevice(item.binding.id)"
          >
            <view class="dot" :class="item.online ? 'dot-online' : 'dot-offline'" />
            <text>{{ workbenchLabel(item.binding.id, item.binding.name) }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <view v-if="loading" class="home-section">
      <view class="pw-list-card">
        <view v-for="n in 3" :key="n" class="home-skeleton-row">
          <view class="home-skeleton-mark pw-skeleton" />
          <view class="home-skeleton-copy">
            <view class="home-skeleton-line is-title pw-skeleton" />
            <view class="home-skeleton-line pw-skeleton" />
          </view>
        </view>
      </view>
    </view>

    <view v-else-if="error && !loadedOnce" class="state-block">
      <view class="state-mark"><AppIcon name="alert" :size="26" tone="orange" /></view>
      <text class="state-title">连不上工作台</text>
      <text class="state-text">{{ error }}</text>
      <view class="pw-btn is-ghost state-btn" role="button" @tap="load">重试</view>
    </view>

    <template v-else>
      <view v-if="error" class="home-offline-tip">
        <text>{{ error }}</text>
      </view>
      <view v-if="offlineAt > 0" class="home-offline-tip">
        <text>离线：显示 {{ relativeTime(new Date(offlineAt).toISOString()) }} 的缓存</text>
      </view>

      <view class="home-section">
        <view class="pw-section-head">
          <text class="pw-section-title">待处理</text>
          <text class="pw-section-count">{{ pendingRows.length }}</text>
        </view>
        <view v-if="pendingRows.length === 0" class="home-empty">
          <AppIcon name="check" :size="16" tone="success" />
          <text>没有待处理事项</text>
        </view>
        <view v-else class="home-pending-list">
          <view
            v-for="item in pendingRows"
            :key="item.id"
            class="home-pending-card"
            role="button"
            @tap="openTask(item)"
          >
            <view class="home-pending-mark">
              <AppIcon :name="item.kind === 'question' ? 'message' : 'shield'" :size="17" tone="orange" />
            </view>
            <view class="home-pending-copy">
              <view class="home-pending-head">
                <text class="home-pending-title">{{ item.kind === 'question' ? '需要回答' : '需要授权' }}</text>
                <text class="home-pending-time">{{ stampText(item.createdAt) }}</text>
              </view>
              <text class="home-pending-session">{{ item.sessionTitle }}</text>
              <text class="home-pending-detail">{{ item.detail || item.title }}</text>
            </view>
            <AppIcon name="chevron-right" :size="15" tone="faint" />
          </view>
        </view>
      </view>

      <view class="home-section">
        <view class="pw-section-head">
          <text class="pw-section-title">执行中</text>
          <text class="pw-section-count">{{ running.length }}</text>
        </view>
        <view v-if="running.length === 0" class="home-empty">
          <AppIcon name="clock" :size="16" tone="faint" />
          <text>没有正在执行的任务</text>
        </view>
        <view v-else class="home-card-list">
          <view
            v-for="item in running"
            :key="item.id"
            class="pw-row home-task-row"
            role="button"
            @tap="openTask(item)"
          >
            <view class="home-running-dot" />
            <view class="pw-row-main">
              <text class="pw-row-title">{{ item.title }}</text>
              <text class="pw-row-sub">{{ item.project }} · 运行中</text>
            </view>
            <AppIcon name="chevron-right" :size="15" tone="faint" />
          </view>
        </view>
      </view>

      <view class="home-section">
        <view class="pw-section-head">
          <text class="pw-section-title">最近完成</text>
          <view class="pw-section-action" role="button" @tap="emit('navigate', 'sessions')">全部会话</view>
        </view>
        <view v-if="recent.length === 0" class="home-empty">
          <AppIcon name="message" :size="16" tone="faint" />
          <text>还没有完成的会话</text>
        </view>
        <view v-else class="home-card-list">
          <view
            v-for="item in recent"
            :key="item.id"
            class="pw-row home-task-row"
            role="button"
            @tap="openTask(item)"
          >
            <view class="home-done-mark"><AppIcon name="check" :size="15" tone="success" /></view>
            <view class="pw-row-main">
              <text class="pw-row-title">{{ item.title }}</text>
              <text class="pw-row-sub">{{ item.project }} · {{ stampText(item.stamp) }}</text>
            </view>
            <AppIcon name="chevron-right" :size="15" tone="faint" />
          </view>
        </view>
      </view>

    </template>

    <view v-if="myWorkItems.length > 0" class="home-section">
      <view class="pw-section-head">
        <text class="pw-section-title">我的团队任务</text>
        <text class="pw-section-count">{{ myWorkItems.length }}</text>
      </view>
      <view class="home-card-list">
        <view
          v-for="item in myWorkItems"
          :key="item.id"
          class="pw-row home-task-row"
          role="button"
          @tap="openWorkItems(item)"
        >
          <view class="home-work-mark">
            <AppIcon name="check" :size="15" :tone="item.status === 'review' ? 'primary' : 'muted'" />
          </view>
          <view class="pw-row-main">
            <text class="pw-row-title">{{ item.title }}</text>
            <text class="pw-row-sub">
              {{ item.projectName || '项目' }} · {{ workItemStatusLabel(item.status) }}
              {{ item.assigneeUserId ? '' : ' · 未分配' }}
            </text>
          </view>
          <AppIcon name="chevron-right" :size="15" tone="faint" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.pw-page-title.home-title {
  font-size: var(--text-base);
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: 0;
}

.pw-icon-btn.is-spinning :deep(.app-icon) {
  animation: home-spin 800ms linear infinite;
}

@keyframes home-spin {
  to {
    transform: rotate(360deg);
  }
}

.home-device-card {
  margin-bottom: 12rpx;
  padding: 22rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.home-device-main {
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.home-device-icon {
  flex: none;
  width: 76rpx;
  height: 76rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 22rpx;
  background: var(--primary-soft);
}

.home-device-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.home-device-name {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.home-device-state {
  display: flex;
  align-items: center;
  color: var(--muted);
  font-size: var(--text-xs);
}

.home-device-btn {
  flex: none;
  min-height: 64rpx;
  padding: 0 24rpx;
  font-size: var(--text-xs);
}

.home-device-list {
  width: 100%;
  margin-top: 16rpx;
  white-space: nowrap;
}

.home-device-track {
  display: inline-flex;
  align-items: center;
  gap: 12rpx;
}

.home-device-chip {
  display: inline-flex;
  align-items: center;
  height: 60rpx;
  padding: 0 20rpx;
  border: 1rpx solid var(--line);
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.home-device-chip.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
}

.home-section {
  margin-top: 12rpx;
}

.home-empty {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 24rpx 26rpx;
  border: 1rpx dashed var(--line-strong);
  border-radius: 26rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.home-pending-list,
.home-card-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.home-pending-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 22rpx 24rpx;
  border: 1rpx solid var(--warm-border);
  border-radius: 28rpx;
  background: var(--warm-soft);
}

.home-pending-mark {
  flex: none;
  width: 68rpx;
  height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 20rpx;
  background: var(--surface);
}

.home-pending-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.home-pending-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.home-pending-title {
  color: var(--warm-ink);
  font-size: var(--text-sm);
  font-weight: 650;
}

.home-pending-time {
  margin-left: auto;
  color: var(--muted);
  font-size: var(--text-xs);
}

.home-pending-session {
  color: var(--ink);
  font-size: var(--text-sm);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.home-pending-detail {
  color: var(--muted);
  font-size: var(--text-xs);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.home-task-row {
  padding: 22rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 26rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.home-task-row .pw-row-title {
  font-size: var(--text-base);
}

.home-running-dot {
  flex: none;
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 6rpx var(--primary-glow);
}

.home-done-mark {
  flex: none;
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: var(--success-soft);
}

.home-work-mark {
  flex: none;
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: var(--surface-2);
}

.home-offline-tip {
  margin-top: 12rpx;
  padding: 14rpx 22rpx;
  border-radius: 20rpx;
  background: var(--warm-soft);
  color: var(--warm-ink);
  font-size: var(--text-xs);
}

.home-skeleton-row {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 24rpx;
}

.home-skeleton-mark {
  flex: none;
  width: 68rpx;
  height: 68rpx;
  border-radius: 20rpx;
}

.home-skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.home-skeleton-line {
  width: 70%;
  height: 20rpx;
}

.home-skeleton-line.is-title {
  width: 46%;
  height: 26rpx;
}

.state-block {
  margin-top: 80rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 0 32rpx;
  text-align: center;
}

.state-mark {
  width: 96rpx;
  height: 96rpx;
  border-radius: 28rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.state-title {
  font-size: var(--text-lg);
  font-weight: 650;
}

.state-text {
  max-width: 560rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.state-btn {
  width: 280rpx;
  margin-top: 8rpx;
}

@media (prefers-reduced-motion: reduce) {
  .pw-icon-btn.is-spinning :deep(.app-icon) {
    animation: none;
  }
}
</style>
