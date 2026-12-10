<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { currentBinding, listBindings } from '@/services/bindings'
import { signOut, useSession } from '@/stores/session'

const session = useSession()
const busy = ref(false)
const boundCount = ref(listBindings().length)
const boundName = ref(currentBinding()?.name ?? '')

const displayName = computed(
  () => session.account?.displayName || session.account?.username || 'yyy',
)

const initial = computed(() => displayName.value.slice(0, 1).toUpperCase())

const workbenchValue = computed(() => `${boundCount.value} 台`)
const workbenchName = computed(() => boundName.value || '未配对')

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  boundCount.value = listBindings().length
  boundName.value = currentBinding()?.name ?? ''
})

function openWorkbenches(): void {
  uni.reLaunch({ url: '/pages/workbenches/index' })
}

function openProjects(): void {
  uni.reLaunch({ url: '/pages/projects/index' })
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

function confirmLogout(): void {
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新登录才能查看工作台，配对关系会保留。',
    confirmText: '退出',
    confirmColor: '#b3403a',
    success: async (res) => {
      if (!res.confirm || busy.value) return
      busy.value = true
      try {
        await signOut()
        uni.reLaunch({ url: '/pages/login/index' })
      } finally {
        busy.value = false
      }
    },
  })
}

function switchAccount(): void {
  // 切换账号必须先清掉本地登录态，否则登录页 onShow 会立刻把用户弹回会话页。
  uni.showModal({
    title: '切换账号',
    content: '当前账号会退出登录，本机的配对关系仍然保留。',
    confirmText: '切换',
    success: async (res) => {
      if (!res.confirm || busy.value) return
      busy.value = true
      try {
        await signOut()
        uni.reLaunch({ url: '/pages/login/index' })
      } finally {
        busy.value = false
      }
    },
  })
}
</script>

<template>
  <view class="pw-screen">
    <AppStatusBar />
    <view class="pw-page with-tabbar">
      <view class="pw-profile-head"><text>我的</text></view>

      <view class="pw-profile-card" role="button" @tap="toast('个人资料')">
        <view class="pw-avatar">{{ initial }}</view>
        <view class="pw-profile-copy">
          <text class="pw-profile-name">{{ displayName }}</text>
          <text class="pw-profile-sub">个人空间</text>
        </view>
        <AppIcon name="chevron-right" :size="16" tone="white" />
      </view>

      <view class="pw-settings-card" style="margin-top: 24rpx">
        <view class="pw-row" role="button" @tap="openWorkbenches">
          <view class="pw-row-icon"><AppIcon name="monitor" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">工作台</text></view>
          <text class="pw-row-value">{{ workbenchValue }}</text>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="toast('团队与公司')">
          <view class="pw-row-icon"><AppIcon name="team" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">团队与公司</text></view>
          <text class="pw-row-value">未加入</text>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="openProjects">
          <view class="pw-row-icon"><AppIcon name="git" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">项目与 Git</text></view>
          <text class="pw-row-value">3 个项目</text>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="toast('Workbench 0.1.0')">
          <view class="pw-row-icon"><AppIcon name="info" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">关于 Workbench</text></view>
          <text class="pw-row-value">0.1.0</text>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="switchAccount">
          <view class="pw-row-icon"><AppIcon name="user" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">切换账号</text></view>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
      </view>

      <view class="pw-settings-card" style="margin-top: 16rpx">
        <view class="pw-row pw-danger-row" role="button" @tap="confirmLogout">
          <text class="pw-row-title">退出登录</text>
        </view>
      </view>
    </view>
    <AppTabbar active="profile" />
  </view>
</template>
