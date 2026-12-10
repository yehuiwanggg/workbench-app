<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { loadPairing, type StoredPairing } from '@/services/device-identity'
import { getGatewayToken, getGatewayUrl, saveGatewayToken, saveGatewayUrl } from '@/services/token-store'
import { signOut, useSession } from '@/stores/session'

const session = useSession()
const pairing = ref<StoredPairing | null>(null)
const busy = ref(false)
const gatewayUrl = ref(getGatewayUrl())
const gatewayToken = ref(getGatewayToken())

const displayName = computed(
  () => session.account?.displayName || session.account?.username || 'yyy',
)

const initial = computed(() => displayName.value.slice(0, 1).toUpperCase())

const workbenchValue = computed(() => (pairing.value ? '1 台' : '0 台'))

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  pairing.value = loadPairing()
  gatewayUrl.value = getGatewayUrl()
  gatewayToken.value = getGatewayToken()
})

function editGateway(): void {
  uni.showModal({
    title: '本机网关',
    content: gatewayUrl.value,
    editable: true,
    placeholderText: 'http://127.0.0.1:8791',
    confirmText: '保存',
    success: (res) => {
      if (!res.confirm) return
      const next = String(res.content ?? '').trim()
      if (next === '') {
        toast('网关地址不能为空')
        return
      }
      saveGatewayUrl(next)
      gatewayUrl.value = next
      toast('已保存')
    },
  })
}

function editGatewayToken(): void {
  uni.showModal({
    title: '网关访问令牌',
    content: gatewayToken.value,
    editable: true,
    placeholderText: '桌面端 › 设置 › 手机远程 › 访问令牌',
    confirmText: '保存',
    success: (res) => {
      if (!res.confirm) return
      saveGatewayToken(String(res.content ?? ''))
      gatewayToken.value = getGatewayToken()
      toast(gatewayToken.value ? '已保存' : '已清除')
    },
  })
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
        <view class="pw-row" role="button" @tap="editGateway">
          <view class="pw-row-icon"><AppIcon name="server" :size="20" tone="green" /></view>
          <view class="pw-row-main">
            <text class="pw-row-title">本机网关</text>
            <text class="pw-row-sub">{{ gatewayUrl }}</text>
          </view>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="editGatewayToken">
          <view class="pw-row-icon"><AppIcon name="key" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">网关令牌</text></view>
          <text class="pw-row-value">{{ gatewayToken ? '已设置' : '未设置' }}</text>
          <AppIcon name="chevron-right" :size="16" tone="faint" />
        </view>
        <view class="pw-row" role="button" @tap="openDevice">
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
        <view class="pw-row" role="button" @tap="toast('外观：跟随系统')">
          <view class="pw-row-icon"><AppIcon name="palette" :size="20" tone="green" /></view>
          <view class="pw-row-main"><text class="pw-row-title">外观</text></view>
          <text class="pw-row-value">跟随系统</text>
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
      </view>

      <view class="pw-settings-card" style="margin-top: 24rpx">
        <view class="pw-row" role="button" @tap="switchAccount">
          <view class="pw-row-main"><text class="pw-row-title" style="text-align: center">切换账号</text></view>
        </view>
        <view class="pw-row pw-danger-row" role="button" @tap="confirmLogout">
          <text class="pw-row-title">退出登录</text>
        </view>
      </view>
    </view>
    <AppTabbar active="profile" />
  </view>
</template>
