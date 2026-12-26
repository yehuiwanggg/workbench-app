<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppActionSheet from '@/components/AppActionSheet.vue'
import {
  listGatewaySessions,
  type GatewaySession,
} from '@/api/gateway'
import { currentBinding, listBindings, setCurrentBinding, type WorkbenchBinding } from '@/services/bindings'
import { resetConnectionCache, probeWorkbenchConnection } from '@/services/connection-status'
import { groupSessionsByProject, projectName } from '@/services/session-projects'
import { isSessionUnread } from '@/services/session-preferences'
import { loadSessionListCache, saveSessionListCache } from '@/services/offline-cache'
import { countByFilter, filterSessions, sessionStamp, type SessionFilter } from '@/utils/session-filter'
import { useSessionListActions } from './useSessionListActions'
import WorkbenchSwitcher from '@/components/WorkbenchSwitcher.vue'
import { describeConnectionError } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { relativeTime } from '@/utils/format'
import type { TabKey } from '@/types/navigation'

interface RecentSession {
  id: string
  title: string
  project: string
  cwd: string
  time: string
  running?: boolean
  unread?: boolean
  pinned?: boolean
  favorite?: boolean
}

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{
  navigate: [tab: TabKey, project?: string]
  openSession: [id: string]
  openDevice: []
}>()

const sessions = ref<GatewaySession[]>([])
const loading = ref(true)
const refreshing = ref(false)
const loadedOnce = ref(false)
const busy = ref(false)
const error = ref('')
const workbenchName = ref('本机工作台')
const connected = ref(false)
const activeProject = ref('')
const query = ref('')
const filter = ref<SessionFilter>('all')
// 离线时展示的缓存时间（0 表示当前是实时数据）。
const offlineAt = ref(0)
// 顶部工作台切换：列出所有绑定，选中后按新绑定重新加载。
const bindings = ref<WorkbenchBinding[]>([])
const currentId = ref(currentBinding()?.id ?? '')

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

const {
  deletingId,
  selectionMode,
  selectedIds,
  pinned,
  favorites,
  lastRead,
  loadPrefs,
  syncBaseline,
  markRead,
  openActions,
  actionSheetSession,
  actionSheetItems,
  handleAction,
  enterSelection,
  exitSelection,
  toggleSelected,
  isSelected,
  archiveSelected,
} = useSessionListActions({ sessions, toast })

/** 网关还没连上时也要显示备注：直接用当前绑定算，别退回机器名/兜底文案。 */
function fallbackWorkbenchName(): string {
  const binding = currentBinding()
  return binding ? workbenchLabel(binding.id, binding.name) : '本机工作台'
}

let pressTimer: ReturnType<typeof setTimeout> | null = null
let pressPoint: { x: number; y: number } | null = null
let suppressOpen = false

function sessionTimeText(item: GatewaySession): string {
  if (item.running) return '进行中'
  const stamp = item.lastReplyAt ?? item.updatedAt
  if (!stamp) return '—'
  return relativeTime(new Date(stamp).toISOString())
}

const orderedSessions = computed<GatewaySession[]>(() => (
  [...sessions.value].sort((a, b) => sessionStamp(b) - sessionStamp(a))
))

const rows = computed<RecentSession[]>(() => orderedSessions.value.map((item) => ({
  id: item.id,
  title: item.title || '未命名会话',
  project: projectName(item.cwd),
  cwd: item.cwd,
  time: sessionTimeText(item),
  running: item.running,
  unread: isSessionUnread(item, lastRead.value),
  pinned: pinned.value.includes(item.id),
  favorite: favorites.value.includes(item.id),
})))

// 切 Tab / 下拉刷新可能同时发起多次请求；只让最后一次生效，避免旧响应把新数据覆盖回去。
let loadToken = 0
// 记住上一次加载用的是哪台工作台：切换工作台后必须清掉旧列表，不能拿 A 的会话冒充 B。
let loadedBindingId = ''

const projects = computed(() => groupSessionsByProject(orderedSessions.value))
const activeName = computed(() => projects.value.find((item) => item.id === activeProject.value)?.name ?? '')
const filterCounts = computed(() => countByFilter(sessions.value, favorites.value, lastRead.value, activeProject.value))
const filterOptions = computed<Array<{ id: SessionFilter; label: string; count: number }>>(() => [
  { id: 'all', label: '全部', count: filterCounts.value.all },
  { id: 'running', label: '运行中', count: filterCounts.value.running },
  { id: 'unread', label: '未读', count: filterCounts.value.unread },
  { id: 'favorite', label: '收藏', count: filterCounts.value.favorite },
])
const filtering = computed(
  () => query.value.trim() !== '' || filter.value !== 'all' || activeProject.value !== '',
)

// 搜索、筛选和置顶排序都在纯函数里算：项目、关键词、状态三类条件叠加。
const recent = computed<RecentSession[]>(() => {
  const matched = filterSessions(sessions.value, {
    query: query.value,
    project: activeProject.value,
    filter: filter.value,
    pinned: pinned.value,
    favorites: favorites.value,
    lastRead: lastRead.value,
  })
  const rowById = new Map(rows.value.map((row) => [row.id, row]))
  return matched.map((item) => rowById.get(item.id)).filter((row): row is RecentSession => row !== undefined)
})

/** 没有绑定工作台时重试没有意义，直接给配对入口。 */
const needPairing = computed(() => error.value.includes('配对'))

onMounted(() => {
  if (props.active) void load()
})

onUnmounted(cancelPress)

// Tab 每次重新激活时静默刷新：保留旧内容，不再把整页替换成「正在读取」。
watch(() => props.active, (active) => {
  if (active) void load()
})

/** 切工作台：写当前绑定后按新绑定清空重拉，避免旧列表残留。 */
function switchWorkbench(id: string): void {
  if (id === currentId.value) return
  setCurrentBinding(id)
  // 清掉上一台的在线探测缓存，load() 会按新绑定强刷一次。
  resetConnectionCache()
  loadedBindingId = ''
  loadedOnce.value = false
  sessions.value = []
  activeProject.value = ''
  void load()
}

async function load(): Promise<void> {
  const token = ++loadToken
  const bindingId = currentBinding()?.id ?? ''
  const bindingChanged = bindingId !== loadedBindingId
  currentId.value = bindingId
  bindings.value = listBindings()
  if (bindingChanged) {
    loadedBindingId = bindingId
    loadedOnce.value = false
    sessions.value = []
    activeProject.value = ''
    offlineAt.value = 0
  }
  if (!loadedOnce.value) loading.value = true
  else refreshing.value = true
  error.value = ''
  try {
    // 在线探测带重试和缓存：切换 Tab、下拉刷新会同时触发多次，
    // 各自打健康检查只会让中继排队，单次抖动还会把绿点打成灰。
    workbenchName.value = fallbackWorkbenchName()
    const [connection, list] = await Promise.all([
      probeWorkbenchConnection(bindingChanged ? { force: true } : {}),
      listGatewaySessions(),
    ])
    if (token !== loadToken) return
    connected.value = connection.online
    workbenchName.value = workbenchLabel(
      connection.id,
      connection.name,
      currentBinding()?.id ?? '',
    )
    sessions.value = list
    offlineAt.value = 0
    saveSessionListCache(bindingId, list)
    loadPrefs(bindingId)
    syncBaseline()
    // 项目已不在列表里时清掉筛选，避免停在一个空结果上。
    if (activeProject.value && !list.some((item) => item.cwd === activeProject.value)) {
      activeProject.value = ''
    }
    loadedOnce.value = true
  } catch (cause) {
    if (token !== loadToken) return
    // 列表请求失败不直接判离线：再确认一次，确认不了才变灰。
    const fallback = await probeWorkbenchConnection({ force: true })
    if (token !== loadToken) return
    connected.value = fallback.online
    const cached = sessions.value.length === 0 ? loadSessionListCache(bindingId) : null
    if (cached) {
      // 离线时用最近一次缓存展示只读列表，恢复连接后下拉刷新即可。
      sessions.value = cached.items
      loadedOnce.value = true
      offlineAt.value = cached.savedAt
      error.value = ''
      loadPrefs(bindingId)
      syncBaseline()
    } else {
      error.value = describeConnectionError(cause)
    }
  } finally {
    if (token === loadToken) {
      loading.value = false
      refreshing.value = false
    }
  }
}

function setProject(cwd: string): void {
  activeProject.value = cwd
  void nextTick()
}

async function newSession(): Promise<void> {
  if (busy.value) return
  if (!connected.value) {
    toast('工作台离线，暂时不能新建会话')
    return
  }
  // 草稿模式：先打开空白对话页，第一条消息发出时才真正创建会话，避免堆空会话。
  emit('openSession', '')
}

function touchPoint(event: Event): { x: number; y: number } | null {
  const touch = (event as unknown as {
    touches?: Array<{ clientX?: number; clientY?: number; pageX?: number; pageY?: number }>
  }).touches?.[0]
  const x = typeof touch?.clientX === 'number' ? touch.clientX : touch?.pageX
  const y = typeof touch?.clientY === 'number' ? touch.clientY : touch?.pageY
  if (typeof x !== 'number' || typeof y !== 'number') return null
  return { x, y }
}

function cancelPress(): void {
  if (pressTimer) {
    clearTimeout(pressTimer)
    pressTimer = null
  }
  pressPoint = null
}

function startSessionPress(event: Event, item: RecentSession): void {
  if (deletingId.value !== '') return
  cancelPress()
  const point = touchPoint(event)
  if (!point) return
  pressPoint = point
  pressTimer = setTimeout(() => {
    pressTimer = null
    suppressOpen = true
    setTimeout(() => { suppressOpen = false }, 800)
    const session = sessions.value.find((entry) => entry.id === item.id)
    if (session) openActions(session)
  }, 550)
}

function moveSessionPress(event: Event): void {
  if (!pressTimer || !pressPoint) return
  const point = touchPoint(event)
  if (!point) return
  if (Math.abs(point.x - pressPoint.x) > 12 || Math.abs(point.y - pressPoint.y) > 12) cancelPress()
}

function openSession(item: RecentSession): void {
  if (suppressOpen) return
  if (selectionMode.value) {
    toggleSelected(item.id)
    return
  }
  const session = sessions.value.find((entry) => entry.id === item.id)
  if (session) markRead(session)
  emit('openSession', item.id)
}

function selectProject(id: string): void {
  activeProject.value = activeProject.value === id ? '' : id
}

function clearFilters(): void {
  query.value = ''
  filter.value = 'all'
  activeProject.value = ''
}

defineExpose({ refresh: load, setProject })
</script>

<template>
  <view class="pw-page with-tabbar">
    <view class="pw-page-head">
      <view>
        <text class="pw-eyebrow">个人空间</text>
        <text class="pw-page-title">会话</text>
      </view>
      <view
        class="pw-icon-btn is-surface"
        :class="{ 'is-spinning': refreshing }"
        role="button"
        aria-label="刷新会话"
        @tap="load"
      >
        <AppIcon name="refresh" :size="21" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <WorkbenchSwitcher
      :items="bindings"
      :current-id="currentId"
      :name="workbenchName"
      :connected="connected"
      :meta="connected ? `在线 · ${projects.length} 个项目` : '未连接'"
      @change="switchWorkbench"
      @manage="emit('openDevice')"
    />

    <view v-if="offlineAt > 0" class="session-offline-banner">
      <text>离线：显示 {{ relativeTime(new Date(offlineAt).toISOString()) }} 的缓存</text>
      <view class="pw-section-action" role="button" @tap="load">重试</view>
    </view>

    <view class="session-tools">
      <view class="session-search">
        <AppIcon name="search" :size="17" tone="faint" />
        <input
          v-model="query"
          class="session-search-input"
          type="text"
          placeholder="搜索会话、项目或路径"
          confirm-type="search"
        />
        <view
          v-if="query !== ''"
          class="session-search-clear"
          role="button"
          aria-label="清空搜索"
          @tap="query = ''"
        >
          <AppIcon name="x" :size="14" tone="faint" />
        </view>
      </view>
      <scroll-view class="project-strip filter-strip" scroll-x :show-scrollbar="false">
        <view class="project-strip-inner">
          <view
            v-for="item in filterOptions"
            :key="item.id"
            class="project-chip"
            :class="{ 'is-active': filter === item.id }"
            role="button"
            @tap="filter = item.id"
          >
            <text class="project-chip-name">{{ item.label }}</text>
            <text class="project-chip-count">{{ item.count }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <view
      class="pw-new-session"
      :class="{ 'is-disabled': !connected }"
      role="button"
      @tap="newSession"
    >
      <view class="pw-plus"><AppIcon name="plus" :size="15" :stroke-width="2.2" tone="white" /></view>
      <text>{{ busy ? '正在新建…' : connected ? '新建会话' : '工作台离线' }}</text>
    </view>

    <template v-if="projects.length > 0">
      <view class="pw-section-head">
        <text class="pw-section-title">项目</text>
      </view>
      <scroll-view class="project-strip" scroll-x :show-scrollbar="false">
        <view class="project-strip-inner">
          <view
            class="project-chip is-all"
            :class="{ 'is-active': activeProject === '' }"
            role="button"
            @tap="selectProject('')"
          >
            <AppIcon name="grid" :size="16" :tone="activeProject === '' ? 'primary' : 'faint'" />
            <text class="project-chip-name">全部</text>
            <text class="project-chip-count">{{ sessions.length }}</text>
          </view>
          <view
            v-for="item in projects"
            :key="item.id"
            class="project-chip"
            :class="{ 'is-active': activeProject === item.id }"
            role="button"
            @tap="selectProject(item.id)"
          >
            <AppIcon name="folder" :size="16" :tone="activeProject === item.id ? 'primary' : 'faint'" />
            <text class="project-chip-name">{{ item.name }}</text>
            <text class="project-chip-count">{{ item.count }}</text>
          </view>
        </view>
      </scroll-view>
    </template>

    <view class="pw-section-head">
      <text class="pw-section-title">{{ activeName || '会话历史' }}</text>
      <view class="session-head-actions">
        <view v-if="activeProject" class="pw-section-action" role="button" @tap="selectProject(activeProject)">清除</view>
        <text v-else class="pw-section-count">{{ recent.length }}</text>
        <view
          v-if="!loading && !error && sessions.length > 0"
          class="pw-section-action"
          role="button"
          @tap="selectionMode ? exitSelection() : enterSelection()"
        >
          {{ selectionMode ? '完成' : '多选' }}
        </view>
      </view>
    </view>

    <view v-if="loading" class="pw-list-card">
      <view v-for="n in 4" :key="n" class="skeleton-row">
        <view class="skeleton-icon pw-skeleton" />
        <view class="skeleton-copy">
          <view class="skeleton-title pw-skeleton" />
          <view class="skeleton-sub pw-skeleton" />
        </view>
      </view>
    </view>
    <view v-else-if="error" class="state-block">
      <view class="state-mark"><AppIcon name="alert" :size="26" tone="orange" /></view>
      <text class="state-title">连不上工作台</text>
      <text class="state-text">{{ error }}</text>
      <view class="state-actions">
        <view class="pw-btn is-ghost" role="button" @tap="load">重试</view>
        <view v-if="needPairing" class="pw-btn is-primary" role="button" @tap="emit('navigate', 'workbenches')">
          添加工作台
        </view>
      </view>
    </view>
    <view v-else-if="recent.length === 0 && filtering" class="state-block">
      <view class="state-mark"><AppIcon name="search" :size="26" tone="primary" /></view>
      <text class="state-title">没有匹配的会话</text>
      <text class="state-text">换个关键词，或清除筛选条件后再看。</text>
      <view class="pw-btn is-ghost state-btn" role="button" @tap="clearFilters">清除筛选</view>
    </view>
    <view v-else-if="recent.length === 0" class="state-block">
      <view class="state-mark"><AppIcon name="message" :size="26" tone="primary" /></view>
      <text class="state-title">还没有会话</text>
      <text class="state-text">新建一个会话，接着在手机上和桌面工作台对话。</text>
      <view class="pw-btn is-primary state-btn" role="button" @tap="newSession">新建会话</view>
    </view>
    <view v-else class="pw-list-card session-list">
      <view
        v-for="item in recent"
        :key="item.id"
        class="pw-row session-row"
        :class="{
          'is-deleting': deletingId === item.id,
          'is-selected': selectionMode && isSelected(item.id),
        }"
        role="button"
        @touchstart="startSessionPress($event, item)"
        @touchmove="moveSessionPress"
        @touchend="cancelPress"
        @touchcancel="cancelPress"
        @tap="openSession(item)"
      >
        <view v-if="selectionMode" class="session-check" :class="{ 'is-checked': isSelected(item.id) }">
          <AppIcon v-if="isSelected(item.id)" name="check" :size="15" tone="white" :stroke-width="2.4" />
        </view>
        <view v-else class="session-icon"><AppIcon name="message" :size="19" tone="primary" /></view>
        <view class="pw-row-main">
          <view class="session-title-line">
            <view v-if="item.pinned" class="session-pin"><AppIcon name="pin" :size="13" tone="primary" /></view>
            <text class="pw-row-title">{{ item.title }}</text>
            <view v-if="item.unread" class="session-unread-dot" aria-label="未读" />
          </view>
          <text class="pw-row-sub">{{ item.project }} · {{ item.time }}</text>
        </view>
        <AppIcon v-if="item.favorite" name="star" :size="15" tone="orange" />
        <text v-if="item.running" class="pw-row-state">运行中</text>
        <AppIcon v-if="!selectionMode" name="chevron-right" :size="15" tone="faint" />
      </view>
    </view>

    <view v-if="selectionMode" class="session-select-bar">
      <text class="session-select-count">已选 {{ selectedIds.length }} 个</text>
      <view class="pw-btn is-ghost session-select-btn" role="button" @tap="exitSelection">取消</view>
      <view
        class="pw-btn is-primary session-select-btn"
        :class="{ 'is-disabled': selectedIds.length === 0 }"
        role="button"
        @tap="archiveSelected"
      >
        归档所选
      </view>
    </view>
    <AppActionSheet
      :visible="actionSheetSession !== null"
      :title="actionSheetSession?.title || '会话操作'"
      :items="actionSheetItems"
      @select="handleAction"
      @close="actionSheetSession = null"
    />
  </view>
</template>

<style scoped lang="scss">
.pw-icon-btn.is-spinning :deep(.app-icon) {
  animation: spin 800ms linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* 项目 chip 单行横向滚动：项目多时只占一行，不把会话列表推到屏幕外。 */
.project-strip {
  width: 100%;
  margin: 0 0 8rpx;
  white-space: nowrap;
}

.project-strip-inner {
  display: inline-flex;
  align-items: center;
  gap: 12rpx;
  padding: 0 2rpx 6rpx;
}

.project-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 8rpx;
  height: 80rpx;
  padding: 0 20rpx;
  border: 1rpx solid var(--line);
  border-radius: 999rpx;
  background: var(--surface);
  transition: background-color 150ms ease, border-color 150ms ease;
}

.project-chip.is-active {
  border-color: rgba(22, 119, 255, 0.24);
  background: var(--primary-soft);
}

.project-chip-name {
  max-width: 260rpx;
  overflow: hidden;
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-chip-count {
  flex: none;
  color: var(--muted);
  font-size: var(--text-xs);
}

.session-list {
  overflow: visible;
  background: transparent;
  border: none;
  border-radius: 0;
  box-shadow: none;
}

.session-row.is-deleting {
  opacity: 0.5;
  pointer-events: none;
}

.session-list .session-row {
  margin-bottom: 12rpx;
  padding: 24rpx 26rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

/* 会话标题允许两行：手机上标题常带项目名，单行会把关键信息截掉。 */
.session-list .pw-row-title {
  display: -webkit-box;
  overflow: hidden;
  white-space: normal;
  text-overflow: clip;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: var(--text-base);
}

.session-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary-soft);
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 22rpx;
  padding: 28rpx 30rpx;
}

.skeleton-row + .skeleton-row {
  border-top: 1rpx solid var(--line);
}

.skeleton-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  flex: none;
}

.skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.skeleton-title {
  width: 52%;
  height: 28rpx;
}

.skeleton-sub {
  width: 72%;
  height: 22rpx;
}

.state-block {
  margin-top: 96rpx;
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

.state-actions {
  width: 100%;
  display: flex;
  gap: 16rpx;
  margin-top: 16rpx;
}

.state-actions .pw-btn {
  flex: 1;
}

.state-btn {
  width: 320rpx;
  margin-top: 16rpx;
}

.session-tools {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-bottom: 8rpx;
}

.session-offline-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 12rpx;
  padding: 14rpx 22rpx;
  border-radius: 20rpx;
  background: var(--warm-soft);
  color: var(--warm-ink);
  font-size: var(--text-xs);
}

.session-search {
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 76rpx;
  padding: 0 22rpx;
  border: 1rpx solid var(--line);
  border-radius: 24rpx;
  background: var(--surface);
}

.session-search-input {
  flex: 1;
  min-width: 0;
  font-size: var(--text-sm);
  color: var(--ink);
}

.session-search-clear {
  flex: none;
  width: 44rpx;
  height: 44rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface-2);
}

.filter-strip {
  margin: 0;
}

.session-head-actions {
  display: flex;
  align-items: center;
  gap: 20rpx;
}

.session-check {
  flex: none;
  width: 44rpx;
  height: 44rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2rpx solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
}

.session-check.is-checked {
  border-color: var(--primary);
  background: var(--primary);
}

.session-title-line {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.session-title-line .pw-row-title {
  flex: 1;
  min-width: 0;
}

.session-pin {
  flex: none;
  display: flex;
  align-items: center;
}

.session-unread-dot {
  flex: none;
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  background: var(--primary);
}

.session-list .session-row.is-selected {
  border-color: rgba(22, 119, 255, 0.4);
  background: var(--primary-soft);
}

.session-select-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(112rpx + env(safe-area-inset-bottom));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx 28rpx;
  border-top: 1rpx solid var(--line);
  background: var(--surface);
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.06);
}

.session-select-count {
  flex: 1;
  color: var(--muted);
  font-size: var(--text-sm);
}

.session-select-btn {
  min-height: 72rpx;
  padding: 0 28rpx;
  font-size: var(--text-sm);
}

.session-select-btn.is-disabled {
  opacity: 0.45;
}

@media (prefers-reduced-motion: reduce) {
  .pw-icon-btn.is-spinning :deep(.app-icon) {
    animation: none;
  }
}
</style>
