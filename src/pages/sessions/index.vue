<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { useSession } from '@/stores/session'

const session = useSession()

interface RecentSession {
  id: string
  title: string
  project: string
  time: string
  pending?: boolean
  running?: boolean
  route: string
}

const recent: RecentSession[] = [
  {
    id: 's-1',
    title: '检查报修单滑动弹窗',
    project: 'yurun-zc-app',
    time: '12 分钟前',
    pending: true,
    route: '/pages/session/index',
  },
  {
    id: 's-2',
    title: '给远程网关补设备鉴权',
    project: 'person-workbench',
    time: '刚刚',
    running: true,
    route: '/pages/session-running/index',
  },
  {
    id: 's-3',
    title: '整理 M0 验证结论',
    project: 'person-workbench',
    time: '昨天 16:12',
    route: '/pages/session/index',
  },
  {
    id: 's-4',
    title: '复现 Maven 子模块依赖失败',
    project: 'yurun-zc-server',
    time: '12 月 7 日',
    route: '/pages/session/index',
  },
]

const projects = [
  { id: 'p-1', name: 'yurun-zc-app', meta: '3 个会话 · 已克隆' },
  { id: 'p-2', name: 'yurun-zc-server', meta: '1 个会话 · 需要 Git 权限' },
  { id: 'p-3', name: 'person-workbench', meta: '5 个会话 · 已克隆' },
]

onShow(() => {
  if (!session.signedIn) uni.reLaunch({ url: '/pages/login/index' })
})

function openSession(item: RecentSession): void {
  uni.navigateTo({ url: item.route })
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
    <view class="pw-page">
      <view class="pw-page-head">
        <view>
          <text class="pw-eyebrow">个人空间</text>
          <text class="pw-page-title">会话</text>
        </view>
        <view class="pw-icon-btn is-surface" role="button" aria-label="搜索会话" @tap="toast('搜索会话')">
          <AppIcon name="search" :size="24" />
        </view>
      </view>

      <view class="pw-device-line" role="button" @tap="openDevice">
        <view class="pw-online-dot" />
        <AppIcon name="monitor" :size="18" />
        <text>公司电脑</text>
        <text class="pw-device-meta">在线 · 2 个项目</text>
        <AppIcon name="chevron-down" :size="18" />
      </view>

      <view class="pw-new-session" role="button" @tap="openSession(recent[0])">
        <view class="pw-plus"><AppIcon name="plus" :size="15" :stroke-width="2.2" /></view>
        <text>新建会话</text>
      </view>

      <view class="pw-section-head">
        <text class="pw-section-title">最近</text>
        <text class="pw-section-count">4</text>
      </view>

      <view class="pw-list-card">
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
          <view v-if="item.pending" class="pw-pending-dot" aria-label="有待处理审批" />
          <text v-else-if="item.running" class="pw-row-state">运行中</text>
        </view>
      </view>

      <view class="pw-section-head">
        <text class="pw-section-title">项目</text>
        <view class="pw-section-action" role="button" @tap="openProjects">全部</view>
      </view>

      <view class="pw-list-card">
        <view v-for="item in projects" :key="item.id" class="pw-row" role="button" @tap="openProjects">
          <view class="pw-row-icon"><AppIcon name="folder" :size="20" /></view>
          <view class="pw-row-main">
            <text class="pw-row-title">{{ item.name }}</text>
            <text class="pw-row-sub">{{ item.meta }}</text>
          </view>
          <AppIcon name="chevron-right" :size="16" class="pw-chevron" />
        </view>
      </view>
    </view>
    <AppTabbar active="sessions" />
  </view>
</template>
