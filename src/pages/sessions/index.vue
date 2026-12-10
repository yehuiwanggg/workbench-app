<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import {
  createGatewaySession,
  getGatewayHealth,
  listGatewaySessions,
  type GatewaySession,
} from '@/api/gateway'
import { useSession } from '@/stores/session'
import { loadPairing } from '@/services/device-identity'
import { groupSessionsByProject, projectName } from '@/services/session-projects'
import { describeConnectionError } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { relativeTime } from '@/utils/format'

const session = useSession()
const sessions = ref<GatewaySession[]>([])
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const workbenchName = ref('本机工作台')
const connected = ref(false)

interface RecentSession {
  id: string
  title: string
  project: string
  cwd: string
  time: string
  running?: boolean
}

const activeProject = ref('')

const rows = computed<RecentSession[]>(() => sessions.value.map((item) => ({
  id: item.id,
  title: item.title || '未命名会话',
  project: projectName(item.cwd),
  cwd: item.cwd,
  time: relativeTime(item.updatedAt ? new Date(item.updatedAt).toISOString() : null),
  running: item.running,
})))

// 选中某个项目后只显示该项目的会话历史，点同一项目再点一次恢复全部。
// 不截断：projects 的计数来自同一份数据，截断会让「项目 21 个」和列表行数对不上。
const recent = computed<RecentSession[]>(() => (
  activeProject.value === ''
    ? rows.value
    : rows.value.filter((item) => item.cwd === activeProject.value)
))

// 项目以工作目录为身份，和项目页共用同一份聚合，两处项目数不会再对不上。
const projects = computed(() => groupSessionsByProject(sessions.value))

const activeName = computed(
  () => projects.value.find((item) => item.id === activeProject.value)?.name ?? '',
)

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  void load()
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [health, list] = await Promise.all([getGatewayHealth(), listGatewaySessions()])
    connected.value = health.bridge.available
    workbenchName.value = workbenchLabel(
      health.workbench.id,
      health.workbench.name,
      loadPairing()?.workbenchId ?? '',
    )
    sessions.value = list
  } catch (cause) {
    connected.value = false
    error.value = describeConnectionError(cause)
  } finally {
    loading.value = false
  }
}

/** 网关护栏的 401 文案里带「令牌」，只有这种情况值得引导去填写。 */
const tokenIssue = computed(() => error.value.includes('令牌'))

function openProfile(): void {
  uni.reLaunch({ url: '/pages/profile/index' })
}

async function newSession(): Promise<void> {
  if (busy.value) return
  // 离线时连不上网关，点了也只会在几秒后报错，直接拦住并说明原因。
  if (!connected.value) {
    toast('工作台离线，暂时不能新建会话')
    return
  }
  busy.value = true
  try {
    const result = await createGatewaySession()
    const id = result.session?.id || result.id || result.sessionId || ''
    if (id === '') throw new Error('工作台没有返回会话 id')
    uni.navigateTo({ url: `/pages/session/index?id=${encodeURIComponent(id)}` })
  } catch (cause) {
    uni.showToast({ title: cause instanceof Error ? cause.message : '新建失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}

function openSession(item: RecentSession): void {
  uni.navigateTo({ url: `/pages/session/index?id=${encodeURIComponent(item.id)}` })
}

function selectProject(id: string): void {
  activeProject.value = activeProject.value === id ? '' : id
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function openProjects(): void {
  uni.reLaunch({ url: '/pages/projects/index' })
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}
</script>

<template>
  <view class="pw-screen">
    <AppStatusBar />
    <view class="pw-page with-tabbar">
      <view class="pw-page-head">
        <view>
          <text class="pw-eyebrow">个人空间</text>
          <text class="pw-page-title">会话</text>
        </view>
        <view class="pw-icon-btn is-surface" role="button" aria-label="刷新会话" @tap="load">
          <AppIcon name="refresh" :size="22" :stroke-width="2" tone="ink2" />
        </view>
      </view>

      <view class="pw-device-line" role="button" @tap="openDevice">
        <view class="pw-online-dot" :class="{ 'is-offline': !connected }" />
        <AppIcon name="monitor" :size="18" :tone="connected ? 'green' : 'faint'" />
        <text>{{ workbenchName }}</text>
        <text class="pw-device-meta">{{ connected ? `在线 · ${projects.length} 个项目` : '未连接' }}</text>
        <AppIcon name="chevron-down" :size="18" tone="faint" />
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
          <view class="pw-section-action" role="button" @tap="openProjects">全部</view>
        </view>
        <scroll-view scroll-x class="project-strip" :show-scrollbar="false">
          <view class="project-strip-inner">
            <view
              v-for="item in projects"
              :key="item.id"
              class="project-chip"
              :class="{ 'is-active': activeProject === item.id }"
              role="button"
              @tap="selectProject(item.id)"
            >
              <AppIcon name="folder" :size="18" :tone="activeProject === item.id ? 'green' : 'faint'" />
              <text class="project-chip-name">{{ item.name }}</text>
              <text class="project-chip-count">{{ item.count }}</text>
            </view>
          </view>
        </scroll-view>
      </template>

      <view class="pw-section-head">
        <text class="pw-section-title">{{ activeName || '会话历史' }}</text>
        <view v-if="activeProject" class="pw-section-action" role="button" @tap="selectProject(activeProject)">清除</view>
        <text v-else class="pw-section-count">{{ recent.length }}</text>
      </view>

      <view v-if="loading" class="cw-empty">正在读取会话…</view>
      <view v-else-if="error" class="cw-empty">
        <text>{{ error }}</text>
        <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="load">重试</view>
        <!-- 令牌无效时重试没有意义，直接给到填写入口。 -->
        <view
          v-if="tokenIssue"
          class="pw-btn is-ghost is-block"
          style="margin-top: 16rpx"
          role="button"
          @tap="openProfile"
        >
          填写网关令牌
        </view>
      </view>
      <view v-else-if="recent.length === 0" class="cw-empty">还没有会话</view>
      <view v-else class="pw-list-card">
        <view
          v-for="item in recent"
          :key="item.id"
          class="pw-row"
          role="button"
          @tap="openSession(item)"
        >
          <view class="pw-row-main">
            <text class="pw-row-title">{{ item.title }}</text>
            <text class="pw-row-sub">{{ item.project }} · {{ item.time }}</text>
          </view>
          <text v-if="item.running" class="pw-row-state">运行中</text>
        </view>
      </view>
    </view>
    <AppTabbar active="sessions" />
  </view>
</template>

<style scoped lang="scss">
/* scroll-view 必须给显式高度，否则 App 端会撑成一大块空白。 */
.project-strip {
  width: 100%;
  height: 96rpx;
  flex: none;
  white-space: nowrap;
  margin: 0 0 8rpx;
}

.project-strip-inner {
  display: inline-flex;
  align-items: center;
  height: 96rpx;
  gap: 16rpx;
  padding: 0 2rpx;
}

.project-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 10rpx;
  height: 88rpx;
  padding: 0 24rpx;
  white-space: nowrap;
  border: 1rpx solid var(--line);
  border-radius: 24rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.project-chip.is-active {
  border-color: rgba(47, 107, 79, 0.28);
  background: var(--green-soft);
}

.project-chip-name {
  white-space: nowrap;
  max-width: 300rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 27rpx;
  font-weight: 550;
  color: var(--ink);
}

.project-chip-count {
  font-size: 24rpx;
  color: var(--muted);
}
</style>
