<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import { listWorkbenches } from '@/api/workbenches'
import { loadPairing } from '@/services/device-identity'
import { relativeTime } from '@/utils/format'
import { useSession } from '@/stores/session'
import type { WorkbenchSummary } from '@/types/control-plane'

interface DeviceItem {
  id: string
  name: string
  online: boolean
  meta: string
  icon: string
}

const session = useSession()
const selectedId = ref('')
const items = ref<DeviceItem[]>([
  { id: 'demo-1', name: '公司电脑', online: true, meta: '在线 · 2 分钟前 · 2 个项目', icon: 'monitor' },
  { id: 'demo-2', name: '家里 MacBook', online: false, meta: '2 小时前在线 · 1 个项目', icon: 'laptop' },
])

function normalizeSelection(): void {
  // 配对记录可能属于另一台工作台，列表刷新后要重新落到当前可用项，避免所有行都显示未选中圆点。
  if (!items.value.some((item) => item.id === selectedId.value)) {
    selectedId.value = items.value.find((item) => item.online)?.id ?? items.value[0]?.id ?? ''
  }
}

onShow(async () => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  selectedId.value = loadPairing()?.workbenchId ?? ''
  normalizeSelection()
  try {
    const list = await listWorkbenches()
    if (!list.length) return
    items.value = list.map((item: WorkbenchSummary): DeviceItem => ({
      id: item.id,
      name: item.name,
      online: item.online,
      meta: item.online
        ? `在线 · ${relativeTime(item.lastSeenAt)} · 0 个项目`
        : `${relativeTime(item.lastSeenAt)}在线 · 0 个项目`,
      icon: 'monitor',
    }))
    normalizeSelection()
  } catch {
    // 页面阶段先用原型样例兜底，后续接会话/项目接口时再替换。
  }
})

function back(): void {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/sessions/index' }),
  })
}

function select(item: DeviceItem): void {
  selectedId.value = item.id
  uni.showToast({ title: `已切换到 ${item.name}`, icon: 'none' })
}

function addDevice(): void {
  uni.navigateTo({ url: '/pages/workbenches/index' })
}
</script>

<template>
  <view class="pw-screen">
    <AppStatusBar />
    <view class="pw-page">
      <view class="pw-page-head">
        <view class="pw-icon-btn is-surface" role="button" aria-label="返回" @tap="back">
          <AppIcon name="arrow-left" :size="20" :stroke-width="2" tone="ink" />
        </view>
        <view style="flex: 1; padding-left: 8rpx">
          <text class="pw-eyebrow">切换设备</text>
          <text class="pw-page-title is-small">工作台</text>
        </view>
      </view>

      <view
        v-for="item in items"
        :key="item.id"
        class="pw-device-card"
        :class="{ 'is-current': selectedId === item.id }"
        role="button"
        @tap="select(item)"
      >
        <view class="pw-device-icon"><AppIcon :name="item.icon" :size="24" tone="green" /></view>
        <view class="pw-device-copy">
          <text class="pw-name">{{ item.name }}</text>
          <text class="pw-meta">{{ item.meta }}</text>
        </view>
        <view v-if="selectedId === item.id" class="pw-check">
          <AppIcon name="check" :size="14" :stroke-width="2.4" tone="white" />
        </view>
        <view v-else class="pw-offline-dot" :aria-label="item.online ? '在线' : '离线'" />
      </view>

      <view class="pw-btn is-ghost is-block" style="margin-top: 32rpx" role="button" @tap="addDevice">
        <AppIcon name="plus" :size="18" tone="green" />
        <text>添加工作台</text>
      </view>
    </view>
  </view>
</template>
