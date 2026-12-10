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
  time: string
  running?: boolean
}

const recent = computed<RecentSession[]>(() => sessions.value.slice(0, 20).map((item) => ({
  id: item.id,
  title: item.title || '未命名会话',
  project: projectName(item.cwd),
  time: relativeTime(item.updatedAt ? new Date(item.updatedAt).toISOString() : null),
  running: item.running,
})))

const projects = computed(() => {
  const counts = new Map<string, number>()
  for (const item of sessions.value) {
    const name = projectName(item.cwd)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return Array.from(counts.entries()).map(([name, count]) => ({
    id: name,
    name,
    meta: `${count} 个会话`,
  }))
})

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  void load()
})

function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || '本机'
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [health, list] = await Promise.all([getGatewayHealth(), listGatewaySessions()])
    connected.value = health.bridge.available
    workbenchName.value = health.workbench.name || '本机工作台'
    sessions.value = list
  } catch (cause) {
    connected.value = false
    error.value = cause instanceof Error ? cause.message : '无法连接本机工作台'
  } finally {
    loading.value = false
  }
}

async function newSession(): Promise<void> {
  if (busy.value) return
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
        <AppIcon name="monitor" :size="18" tone="green" />
        <text>{{ workbenchName }}</text>
        <text class="pw-device-meta">{{ connected ? `在线 · ${projects.length} 个项目` : '未连接' }}</text>
        <AppIcon name="chevron-down" :size="18" tone="faint" />
      </view>

      <view class="pw-new-session" role="button" @tap="newSession">
        <view class="pw-plus"><AppIcon name="plus" :size="15" :stroke-width="2.2" tone="white" /></view>
        <text>{{ busy ? '正在新建…' : '新建会话' }}</text>
      </view>

      <view class="pw-section-head">
        <text class="pw-section-title">最近</text>
        <text class="pw-section-count">{{ recent.length }}</text>
      </view>

      <view v-if="loading" class="cw-empty">正在读取会话…</view>
      <view v-else-if="error" class="cw-empty">
        <text>{{ error }}</text>
        <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="load">重试</view>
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

      <template v-if="projects.length > 0">
        <view class="pw-section-head">
          <text class="pw-section-title">项目</text>
          <view class="pw-section-action" role="button" @tap="openProjects">全部</view>
        </view>

        <view class="pw-list-card">
          <view v-for="item in projects" :key="item.id" class="pw-row" role="button" @tap="openProjects">
            <view class="pw-row-icon"><AppIcon name="folder" :size="20" tone="green" /></view>
            <view class="pw-row-main">
              <text class="pw-row-title">{{ item.name }}</text>
              <text class="pw-row-sub">{{ item.meta }}</text>
            </view>
            <AppIcon name="chevron-right" :size="16" tone="faint" />
          </view>
        </view>
      </template>
    </view>
    <AppTabbar active="sessions" />
  </view>
</template>
