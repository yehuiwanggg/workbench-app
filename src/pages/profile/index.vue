<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import BottomTabs from '@/components/BottomTabs.vue'
import { loadPairing, type StoredPairing } from '@/services/device-identity'
import { signOut, useSession } from '@/stores/session'

const session = useSession()
const pairing = ref<StoredPairing | null>(null)
const busy = ref(false)

const initial = computed(() => {
  const name = session.account?.displayName || session.account?.username || 'W'
  return name.slice(0, 1).toUpperCase()
})

const roleLabel = computed(() =>
  session.account?.instanceRole === 'admin' ? '实例管理员' : '成员',
)

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  pairing.value = loadPairing()
})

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
</script>

<template>
  <view class="screen profile-screen">
    <view class="safe-top page-pad">
      <view class="top-row">
        <text class="title-xl">我的</text>
      </view>

      <view class="account-block">
        <view class="avatar">{{ initial }}</view>
        <view class="account-copy">
          <text class="account-name">{{ session.account?.displayName || session.account?.username }}</text>
          <text class="account-handle">@{{ session.account?.username }}</text>
        </view>
        <view class="pill pill-grey">{{ roleLabel }}</view>
      </view>

      <view class="section">
        <text class="section-label">连接</text>
        <view class="card group">
          <view class="row">
            <text class="row-label">控制面</text>
            <text class="row-value mono">{{ session.serverUrl }}</text>
          </view>
          <view class="row">
            <text class="row-label">当前设备</text>
            <text class="row-value">{{ pairing?.deviceName || '尚未配对' }}</text>
          </view>
          <view v-if="pairing" class="row">
            <text class="row-label">已连接工作台</text>
            <text class="row-value">{{ pairing.workbenchName }}</text>
          </view>
        </view>
      </view>

      <view class="section">
        <text class="section-label">关于</text>
        <view class="card group">
          <view class="row">
            <text class="row-label">版本</text>
            <text class="row-value muted">0.1.0</text>
          </view>
          <view class="row">
            <text class="row-label">客户端</text>
            <text class="row-value muted">uni-app</text>
          </view>
        </view>
      </view>

      <button class="btn logout-btn" :disabled="busy" @tap="confirmLogout">
        {{ busy ? '正在退出…' : '退出登录' }}
      </button>
    </view>

    <BottomTabs active="profile" />
  </view>
</template>

<style scoped lang="scss">
.profile-screen {
  padding-bottom: calc(150rpx + env(safe-area-inset-bottom));
}

.top-row {
  margin-top: 32rpx;
  margin-bottom: 52rpx;
}

.account-block {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 0 4rpx 40rpx;
}

.avatar {
  width: 108rpx;
  height: 108rpx;
  border-radius: 50%;
  background: var(--primary);
  color: #ffffff;
  font-size: 42rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.account-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.account-name {
  font-size: 34rpx;
  font-weight: 600;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-handle {
  font-size: 24rpx;
  color: var(--muted);
}

.section {
  margin-bottom: 36rpx;
}

.section-label {
  display: block;
  font-size: 23rpx;
  color: var(--muted);
  letter-spacing: 2rpx;
  margin: 0 0 14rpx 8rpx;
}

.group {
  padding: 0 30rpx;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  min-height: 96rpx;
  border-bottom: 1rpx solid var(--line);
}

.row:last-child {
  border-bottom: none;
}

.row-label {
  font-size: 27rpx;
  color: var(--ink-2);
  flex-shrink: 0;
}

.row-value {
  font-size: 26rpx;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mono {
  font-family: var(--mono);
  font-size: 23rpx;
}

.logout-btn {
  margin-top: 64rpx;
  background: var(--surface);
  border: 1rpx solid var(--line-strong);
  color: var(--red);
}
</style>
