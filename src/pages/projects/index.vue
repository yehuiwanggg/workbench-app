<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { getGatewayHealth, listGatewaySessions, type GatewaySession } from '@/api/gateway'
import { loadPairing } from '@/services/device-identity'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'

interface ProjectItem {
  id: string
  name: string
  path: string
  count: number
}

const session = useSession()
const sessions = ref<GatewaySession[]>([])
const workbenchName = ref('本机工作台')
const connected = ref(false)
const loading = ref(true)
const error = ref('')

const projects = computed<ProjectItem[]>(() => {
  const grouped = new Map<string, number>()
  for (const item of sessions.value) {
    const cwd = item.cwd || ''
    grouped.set(cwd, (grouped.get(cwd) ?? 0) + 1)
  }
  return Array.from(grouped.entries())
    .filter(([cwd]) => cwd !== '')
    .map(([cwd, count]) => ({
      id: cwd,
      name: cwd.split(/[\\/]/).filter(Boolean).pop() || cwd,
      path: cwd,
      count,
    }))
})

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
    error.value = cause instanceof Error ? cause.message : '无法连接本机工作台'
  } finally {
    loading.value = false
  }
}

function openProjects(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

function openProject(_item: ProjectItem): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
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
          <text class="pw-page-title">项目</text>
        </view>
        <view class="pw-icon-btn is-surface" role="button" aria-label="添加项目" @tap="toast('项目由桌面端工作区管理')">
          <AppIcon name="plus" :size="22" :stroke-width="2" tone="ink2" />
        </view>
      </view>

      <view class="pw-device-line" role="button" @tap="load">
        <view class="pw-online-dot" :class="{ 'is-offline': !connected }" />
        <AppIcon name="monitor" :size="18" tone="green" />
        <text>{{ workbenchName }}</text>
        <text class="pw-device-meta">{{ connected ? `在线 · ${projects.length} 个项目` : '未连接' }}</text>
      </view>

      <view v-if="loading" class="cw-empty">正在读取项目…</view>
      <view v-else-if="error" class="cw-empty">
        <text>{{ error }}</text>
        <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="load">重试</view>
      </view>
      <view v-else-if="projects.length === 0" class="cw-empty">还没有项目</view>
      <view v-else class="pw-list-card">
        <view v-for="item in projects" :key="item.id" class="pw-project-card" role="button" @tap="openProject(item)">
          <view class="pw-project-top">
            <view class="pw-project-icon"><AppIcon name="folder" :size="22" tone="green" /></view>
            <view class="pw-project-copy">
              <text class="pw-project-name">{{ item.name }}</text>
              <text class="pw-project-git">{{ item.path }}</text>
            </view>
            <text class="pw-badge is-ok">已连接</text>
          </view>
          <view class="pw-project-meta">
            <text>{{ item.count }} 个会话</text>
            <text>{{ workbenchName }}</text>
            <AppIcon name="chevron-right" :size="16" tone="faint" />
          </view>
        </view>
      </view>
    </view>
    <AppTabbar active="projects" />
  </view>
</template>
