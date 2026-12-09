<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { useSession } from '@/stores/session'

const session = useSession()

const projects = [
  {
    id: 'p-1',
    name: 'yurun-zc-app',
    git: 'gitee.com/yyy/yurun-zc-app',
    status: '已克隆',
    state: 'ok',
    sessions: '3 个会话',
    branch: 'main',
    device: '公司电脑',
  },
  {
    id: 'p-2',
    name: 'yurun-zc-server',
    git: 'gitlab.com/yyy/yurun-zc-server',
    status: '需要 Git 权限',
    state: 'warn',
    sessions: '1 个会话',
    branch: 'develop',
    device: '公司电脑',
  },
  {
    id: 'p-3',
    name: 'person-workbench',
    git: 'github.com/yyy/person-workbench',
    status: '已克隆',
    state: 'ok',
    sessions: '5 个会话',
    branch: 'main',
    device: '2 台工作台',
  },
]

onShow(() => {
  if (!session.signedIn) uni.reLaunch({ url: '/pages/login/index' })
})

function openProjects(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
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
          <text class="pw-page-title">项目</text>
        </view>
        <view class="pw-icon-btn is-surface" role="button" aria-label="添加项目" @tap="toast('通过 Git 地址添加项目')">
          <AppIcon name="plus" :size="24" />
        </view>
      </view>

      <text class="pw-muted-note">3 个项目 · 2 台工作台</text>

      <view v-for="item in projects" :key="item.id" class="pw-project-card" role="button" @tap="openProjects">
        <view class="pw-project-top">
          <view class="pw-project-icon"><AppIcon name="folder" :size="22" /></view>
          <view class="pw-project-copy">
            <text class="pw-project-name">{{ item.name }}</text>
            <text class="pw-project-git">{{ item.git }}</text>
          </view>
          <text class="pw-badge" :class="item.state === 'ok' ? 'is-ok' : 'is-warn'">{{ item.status }}</text>
        </view>
        <view class="pw-project-meta">
          <text>{{ item.sessions }}</text>
          <text>{{ item.branch }}</text>
          <text>{{ item.device }}</text>
          <AppIcon name="chevron-right" :size="16" class="pw-chevron" />
        </view>
      </view>
    </view>
    <AppTabbar active="projects" />
  </view>
</template>
