<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppActionSheet from '@/components/AppActionSheet.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import {
  gatewayWorkbenchAction,
  getGatewayWorkbenchLogs,
  getGatewayWorkbenchState,
  openGatewayPreview,
  type GatewayWorkbenchAction,
  type GatewayWorkbenchJob,
  type GatewayWorkbenchProject,
  type GatewayWorkbenchState,
} from '@/api/gateway'
import { currentBinding } from '@/services/bindings'
import { workbenchLabel } from '@/services/workbench-alias'
import { describeConnectionError, errorText } from '@/services/workbench-connection'
import { projectName } from '@/utils/project-name'
import { filterWorkbenchProjects } from '@/utils/workbench-project'

const props = defineProps<{ active: boolean }>()

const POLL_MS = 5_000
const SERVER_STATUS_LABELS: Record<string, string> = {
  running: '运行中',
  starting: '启动中',
  installing: '安装依赖中',
  stopped: '已停止',
  error: '异常',
  failed: '失败',
}
const JOB_STATUS_LABELS: Record<string, string> = {
  running: '构建中',
  ok: '构建成功',
  error: '构建失败',
  cancelled: '已取消',
}
const ACTION_LABELS: Record<GatewayWorkbenchAction, string> = {
  start: '启动',
  stop: '停止',
  build: '构建',
  restart: '重启',
}

const state = ref<GatewayWorkbenchState | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const error = ref('')
const busyKey = ref('')
const logsOpenId = ref('')
const logs = ref<string[]>([])
const logsLoading = ref(false)
const logsCursor = ref<{ cursor?: number; generation?: string }>({})
const openJobId = ref('')
const previewChoice = ref<{ url: string; minutes: number; title: string } | null>(null)
const previewActions = [
  { id: 'open', label: '在应用内打开预览' },
  { id: 'copy', label: '复制预览地址' },
]
const pendingAction = ref<{
  project: GatewayWorkbenchProject
  action: GatewayWorkbenchAction
  title: string
  content: string
  confirmText: string
  danger: boolean
} | null>(null)

let loadToken = 0
let timer: ReturnType<typeof setInterval> | null = null
let loadingNow = false

const workbenchName = computed(() => {
  const binding = currentBinding()
  return binding ? workbenchLabel(binding.id, binding.name) : '本机工作台'
})

const projects = computed<GatewayWorkbenchProject[]>(() =>
  filterWorkbenchProjects(state.value?.projects ?? []))
const servers = computed(() => new Map((state.value?.servers ?? []).map((server) => [server.id, server])))
const jobs = computed<GatewayWorkbenchJob[]>(() => state.value?.jobs ?? [])

function serverOf(id: string) {
  return servers.value.get(id)
}

function serverStatusLabel(id: string): string {
  const status = serverOf(id)?.status ?? 'stopped'
  return SERVER_STATUS_LABELS[status] ?? status
}

function serverStatusClass(id: string): string {
  const status = serverOf(id)?.status ?? 'stopped'
  if (status === 'running') return 'is-running'
  if (status === 'error' || status === 'failed') return 'is-error'
  if (status === 'starting' || status === 'installing') return 'is-busy'
  return 'is-stopped'
}

function isActive(id: string): boolean {
  const status = serverOf(id)?.status ?? 'stopped'
  return status === 'running' || status === 'starting' || status === 'installing'
}

function busy(id: string, action: string): boolean {
  return busyKey.value === `${id}:${action}`
}

function anyBusy(id: string): boolean {
  return busyKey.value.startsWith(`${id}:`)
}

function jobOf(id: string): GatewayWorkbenchJob | undefined {
  return jobs.value.find((job) => job.projectId === id)
}

function jobLabel(job: GatewayWorkbenchJob): string {
  return JOB_STATUS_LABELS[job.status] ?? job.status
}

function jobMeta(job: GatewayWorkbenchJob): string {
  const seconds = job.duration > 0 ? Math.max(1, Math.round(job.duration / 1000)) : 0
  const parts: string[] = []
  if (seconds > 0) parts.push(`${seconds}s`)
  if (job.exitCode !== null && job.exitCode !== undefined) parts.push(`退出码 ${job.exitCode}`)
  return parts.join(' · ')
}

function relativeStart(stamp: number): string {
  if (!stamp) return ''
  const diff = Math.max(0, Date.now() - stamp)
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  return `${Math.floor(diff / 86_400_000)} 天前`
}

async function load(silent = false): Promise<void> {
  if (loadingNow) return
  loadingNow = true
  const token = ++loadToken
  if (!silent) refreshing.value = true
  if (!state.value && !silent) loading.value = true
  try {
    const next = await getGatewayWorkbenchState()
    if (token !== loadToken) return
    state.value = next
    error.value = ''
  } catch (cause) {
    if (token !== loadToken) return
    error.value = describeConnectionError(cause)
  } finally {
    loadingNow = false
    if (token === loadToken) {
      loading.value = false
      refreshing.value = false
    }
  }
}

function confirmAction(project: GatewayWorkbenchProject, action: GatewayWorkbenchAction): void {
  if (anyBusy(project.id)) return
  const name = project.name || projectName(project.path)
  const content = action === 'stop'
    ? `停止「${name}」？正在运行的服务会中断。`
    : action === 'build'
      ? `在「${name}」执行构建？产物写入项目目录。`
      : action === 'restart'
        ? `重启「${name}」？服务会先停止再启动。`
        : `启动「${name}」？会在电脑上运行项目命令。`
  pendingAction.value = {
    project,
    action,
    title: `${ACTION_LABELS[action]}：${name}`,
    content,
    confirmText: ACTION_LABELS[action],
    danger: action === 'stop' || action === 'restart',
  }
}

function confirmPendingAction(): void {
  const pending = pendingAction.value
  pendingAction.value = null
  if (pending) void applyAction(pending.project, pending.action)
}

async function applyAction(project: GatewayWorkbenchProject, action: GatewayWorkbenchAction): Promise<void> {
  if (busyKey.value !== '') return
  busyKey.value = `${project.id}:${action}`
  try {
    await gatewayWorkbenchAction({ action, id: project.id })
    uni.showToast({
      title: action === 'build' ? '构建已开始' : action === 'stop' ? '已停止' : '操作已提交',
      icon: 'none',
    })
    await load(true)
    if (logsOpenId.value === project.id) await loadLogs(project.id, true)
  } catch (cause) {
    uni.showToast({ title: errorText(cause, `${ACTION_LABELS[action]}失败`), icon: 'none' })
  } finally {
    busyKey.value = ''
  }
}

function logTextOf(line: string | { text?: string }): string {
  if (typeof line === 'string') return line
  return typeof line?.text === 'string' ? line.text : ''
}

async function loadLogs(projectId: string, append = false): Promise<void> {
  if (logsLoading.value) return
  logsLoading.value = true
  try {
    const result = await getGatewayWorkbenchLogs({
      id: projectId,
      ...(logsCursor.value.generation ? { generation: logsCursor.value.generation } : {}),
      ...(logsCursor.value.cursor !== undefined ? { cursor: String(logsCursor.value.cursor) } : {}),
    })
    const lines = (result.lines ?? []).map(logTextOf).filter((line) => line !== '')
    logs.value = (append ? [...logs.value, ...lines] : lines).slice(-300)
    logsCursor.value = { cursor: result.cursor, generation: result.generation }
  } catch (cause) {
    uni.showToast({ title: errorText(cause, '读取日志失败'), icon: 'none' })
  } finally {
    logsLoading.value = false
  }
}

async function toggleLogs(projectId: string): Promise<void> {
  if (logsOpenId.value === projectId) {
    logsOpenId.value = ''
    return
  }
  logsOpenId.value = projectId
  logs.value = []
  logsCursor.value = {}
  await loadLogs(projectId)
}

function toggleJob(job: GatewayWorkbenchJob): void {
  openJobId.value = openJobId.value === job.id ? '' : job.id
}

async function openPreview(project: GatewayWorkbenchProject): Promise<void> {
  const server = serverOf(project.id)
  if (!server || server.status !== 'running' || !server.port) return
  if (busyKey.value !== '') return
  busyKey.value = `${project.id}:preview`
  try {
    const result = await openGatewayPreview(server.port)
    const url = result.urls[0] ?? ''
    if (url === '') {
      uni.showToast({ title: '没有可用的局域网预览地址', icon: 'none' })
      return
    }
    const minutes = Math.max(1, Math.round(result.ttlSec / 60))
    previewChoice.value = { url, minutes, title: project.name || '项目预览' }
  } catch (cause) {
    uni.showToast({ title: errorText(cause, '打开预览失败'), icon: 'none' })
  } finally {
    busyKey.value = ''
  }
}

function choosePreview(id: string): void {
  const choice = previewChoice.value
  if (choice === null) return
  previewChoice.value = null
  if (id === 'open') {
    uni.navigateTo({
      url: `/pages/preview/index?url=${encodeURIComponent(choice.url)}&title=${encodeURIComponent(choice.title)}`,
    })
    return
  }
  if (id === 'copy') {
    uni.setClipboardData({
      data: choice.url,
      success: () => uni.showToast({ title: `地址已复制（${choice.minutes} 分钟内有效）`, icon: 'none' }),
    })
  }
}

function startPolling(): void {
  if (timer !== null) return
  timer = setInterval(() => {
    if (props.active) void load(true)
  }, POLL_MS)
}

function stopPolling(): void {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

onMounted(() => {
  if (props.active) void load()
  startPolling()
})

onUnmounted(stopPolling)

watch(() => props.active, (active) => {
  if (active) {
    void load(true)
    if (logsOpenId.value !== '') void loadLogs(logsOpenId.value, true)
  }
})

defineExpose({ refresh: () => load() })
</script>

<template>
  <view class="device-panel">
    <view class="device-head">
      <view class="device-head-copy">
        <text class="device-title">当前工作台项目</text>
        <text class="device-sub">{{ workbenchName }} · {{ projects.length }} 个项目</text>
      </view>
      <view
        class="pw-icon-btn is-surface device-refresh"
        :class="{ 'is-spinning': refreshing }"
        role="button"
        aria-label="刷新工作台状态"
        @tap="load()"
      >
        <AppIcon name="refresh" :size="17" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view v-if="loading" class="device-skeleton">
      <view v-for="n in 2" :key="n" class="device-skeleton-row">
        <view class="device-skeleton-mark pw-skeleton" />
        <view class="device-skeleton-copy">
          <view class="device-skeleton-line is-title pw-skeleton" />
          <view class="device-skeleton-line pw-skeleton" />
        </view>
      </view>
    </view>

    <view v-else-if="error && state === null" class="device-empty">
      <AppIcon name="alert" :size="18" tone="orange" />
      <text class="device-empty-text">{{ error }}</text>
      <view class="pw-btn is-ghost device-retry" role="button" @tap="load()">重试</view>
    </view>

    <view v-else-if="projects.length === 0" class="device-empty">
      <AppIcon name="monitor" :size="18" tone="faint" />
      <text class="device-empty-text">这台工作台上还没有项目</text>
    </view>

    <template v-else>
      <view v-if="error" class="device-offline-tip">{{ error }}</view>
      <view v-for="project in projects" :key="project.id" class="device-project">
        <view class="device-project-head">
          <view class="device-project-copy">
            <text class="device-project-name">{{ project.name || projectName(project.path) }}</text>
            <text class="device-project-path">{{ projectName(project.path) }} · {{ project.kind || '项目' }}{{ project.port ? ` · 端口 ${project.port}` : '' }}</text>
          </view>
          <view class="device-status" :class="serverStatusClass(project.id)">
            <view class="device-status-dot" />
            <text>{{ serverStatusLabel(project.id) }}</text>
          </view>
        </view>

        <view v-if="serverOf(project.id)?.outputLast" class="device-output-last">
          {{ serverOf(project.id)?.outputLast }}
        </view>

        <view class="device-actions">
          <view
            v-if="!isActive(project.id)"
            class="device-action is-primary"
            :class="{ 'is-disabled': anyBusy(project.id) }"
            role="button"
            @tap="confirmAction(project, 'start')"
          >
            {{ busy(project.id, 'start') ? '启动中…' : '启动' }}
          </view>
          <view
            v-else
            class="device-action"
            :class="{ 'is-disabled': anyBusy(project.id) }"
            role="button"
            @tap="confirmAction(project, 'stop')"
          >
            {{ busy(project.id, 'stop') ? '停止中…' : '停止' }}
          </view>
          <view
            class="device-action"
            :class="{ 'is-disabled': anyBusy(project.id) }"
            role="button"
            @tap="confirmAction(project, 'build')"
          >
            {{ busy(project.id, 'build') ? '构建中…' : '构建' }}
          </view>
          <view
            v-if="isActive(project.id)"
            class="device-action"
            :class="{ 'is-disabled': anyBusy(project.id) }"
            role="button"
            @tap="confirmAction(project, 'restart')"
          >
            {{ busy(project.id, 'restart') ? '重启中…' : '重启' }}
          </view>
          <view class="device-action is-ghost" role="button" @tap="toggleLogs(project.id)">
            {{ logsOpenId === project.id ? '收起日志' : '日志' }}
          </view>
          <view
            v-if="serverOf(project.id)?.status === 'running' && serverOf(project.id)?.port"
            class="device-action is-preview"
            :class="{ 'is-disabled': anyBusy(project.id) }"
            role="button"
            @tap="openPreview(project)"
          >
            {{ busy(project.id, 'preview') ? '打开中…' : '手机预览' }}
          </view>
        </view>

        <view v-if="jobOf(project.id)" class="device-job">
          <view class="device-job-head" role="button" @tap="toggleJob(jobOf(project.id)!)">
            <AppIcon name="code" :size="14" tone="muted" />
            <text class="device-job-title">最近构建：{{ jobLabel(jobOf(project.id)!) }}</text>
            <text class="device-job-meta">{{ jobMeta(jobOf(project.id)!) }}</text>
            <AppIcon
              :name="openJobId === jobOf(project.id)!.id ? 'chevron-up' : 'chevron-down'"
              :size="13"
              tone="faint"
            />
          </view>
          <scroll-view
            v-if="openJobId === jobOf(project.id)!.id"
            class="device-job-output"
            scroll-y
          >
            <text class="device-log-text">{{ jobOf(project.id)!.output || '没有输出' }}</text>
          </scroll-view>
        </view>

    <view v-if="logsOpenId === project.id" class="device-logs">
          <view class="device-logs-head">
            <text class="device-logs-title">服务日志</text>
            <view class="device-logs-refresh" role="button" @tap="loadLogs(project.id, true)">
              {{ logsLoading ? '读取中…' : '刷新' }}
            </view>
          </view>
          <scroll-view class="device-logs-body" scroll-y>
            <text class="device-log-text">{{ logs.length > 0 ? logs.join('\n') : '暂无日志' }}</text>
          </scroll-view>
        </view>
      </view>
    </template>
    <AppActionSheet
      :visible="previewChoice !== null"
      title="手机预览"
      :items="previewActions"
      @select="choosePreview"
      @close="previewChoice = null"
    />
    <AppConfirmDialog
      :visible="pendingAction !== null"
      :title="pendingAction?.title || ''"
      :content="pendingAction?.content || ''"
      :confirm-text="pendingAction?.confirmText || '确定'"
      :danger="pendingAction?.danger === true"
      @confirm="confirmPendingAction"
      @cancel="pendingAction = null"
    />
  </view>
</template>

<style scoped lang="scss">
.device-panel {
  margin-bottom: 24rpx;
  padding: 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.device-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 18rpx;
}

.device-head-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.device-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.device-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.device-refresh {
  width: 64rpx;
  height: 64rpx;
}

.device-refresh.is-spinning :deep(.app-icon) {
  animation: device-spin 800ms linear infinite;
}

@keyframes device-spin {
  to {
    transform: rotate(360deg);
  }
}

.device-project {
  margin-bottom: 14rpx;
  padding: 20rpx;
  border: 1rpx solid var(--line);
  border-radius: 24rpx;
  background: var(--surface-2);
}

.device-project:last-child {
  margin-bottom: 0;
}

.device-project-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.device-project-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.device-project-name {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.device-project-path {
  color: var(--muted);
  font-size: var(--text-xs);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.device-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
}

.device-status-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--faint);
}

.device-status.is-running {
  background: var(--success-soft);
  color: var(--success);
}

.device-status.is-running .device-status-dot {
  background: var(--success);
}

.device-status.is-busy {
  background: var(--primary-soft);
  color: var(--primary);
}

.device-status.is-busy .device-status-dot {
  background: var(--primary);
}

.device-status.is-error {
  background: var(--red-soft);
  color: var(--red);
}

.device-status.is-error .device-status-dot {
  background: var(--red);
}

.device-output-last {
  margin-top: 12rpx;
  padding: 10rpx 16rpx;
  border-radius: 14rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-family: var(--mono);
  font-size: var(--text-xs);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.device-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 14rpx;
}

.device-action {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 18rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 16rpx;
  background: var(--surface);
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.device-action.is-primary {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.device-action.is-ghost {
  background: transparent;
}

.device-action.is-preview {
  border-color: rgba(76, 141, 255, 0.4);
  background: var(--primary-soft);
  color: var(--primary);
}

.device-action.is-disabled {
  opacity: 0.45;
}

.device-job {
  margin-top: 14rpx;
  border-radius: 18rpx;
  background: var(--surface-2);
  overflow: hidden;
}

.device-job-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 14rpx 16rpx;
}

.device-job-title {
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.device-job-meta {
  margin-left: auto;
  color: var(--muted);
  font-size: var(--text-xs);
}

.device-job-output,
.device-logs-body {
  max-height: 320rpx;
  padding: 0 16rpx 14rpx;
}

.device-logs {
  margin-top: 14rpx;
  border-radius: 18rpx;
  background: var(--surface-2);
  overflow: hidden;
}

.device-logs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14rpx 16rpx 8rpx;
}

.device-logs-title {
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.device-logs-refresh {
  padding: 4rpx 10rpx;
  color: var(--primary);
  font-size: var(--text-xs);
}

.device-log-text {
  display: block;
  color: var(--muted);
  font-family: var(--mono);
  font-size: var(--text-xs);
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.device-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
  padding: 24rpx 12rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  text-align: center;
}

.device-empty-text {
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.device-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}

.device-offline-tip {
  margin-bottom: 12rpx;
  padding: 12rpx 18rpx;
  border-radius: 16rpx;
  background: var(--warm-soft);
  color: var(--warm-ink);
  font-size: var(--text-xs);
}

.device-skeleton-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx 0;
}

.device-skeleton-mark {
  flex: none;
  width: 60rpx;
  height: 60rpx;
  border-radius: 18rpx;
}

.device-skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.device-skeleton-line {
  width: 68%;
  height: 20rpx;
}

.device-skeleton-line.is-title {
  width: 44%;
  height: 26rpx;
}

@media (prefers-reduced-motion: reduce) {
  .device-refresh.is-spinning :deep(.app-icon) {
    animation: none;
  }
}
</style>
