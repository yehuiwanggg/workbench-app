<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import { listWorkbenchesWithGateway } from '@/services/workbench-connection'
import { loadPairing } from '@/services/device-identity'
import { getWorkbenchAlias, setWorkbenchAlias } from '@/services/workbench-alias'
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

/** 列表展示用的行：raw 永远是机器名，name 有备注时换成备注。 */
type DeviceRow = DeviceItem & { alias: string; raw: string }

const session = useSession()
const selectedId = ref('')
// 这里只展示控制面返回的真实工作台；列表为空不是错误，按空态处理，不再拿原型样例兜底。
const rawItems = ref<DeviceItem[]>([])
const loading = ref(true)
const error = ref('')
// 列表只来自网关时，点这一条等于回到正在用的会话，不需要再配对。
const localOnly = ref(false)

// 备注存在本地存储里，不是响应式数据；改完后 +1 让列表重新计算一次。
const aliasVersion = ref(0)

const items = computed<DeviceRow[]>(() => {
  void aliasVersion.value
  return rawItems.value.map((item) => {
    // 备注同时按服务端 id 和机器名存，两个键任一命中都算同一台机器。
    const alias = getWorkbenchAlias([item.id, item.name])
    return { ...item, alias, raw: item.name, name: alias || item.name }
  })
})

function normalizeSelection(): void {
  // 配对记录可能属于另一台工作台，列表刷新后要重新落到当前可用项，避免所有行都显示未选中圆点。
  if (!items.value.some((item) => item.id === selectedId.value)) {
    selectedId.value = items.value.find((item) => item.online)?.id ?? items.value[0]?.id ?? ''
  }
}

async function load(): Promise<void> {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  selectedId.value = loadPairing()?.workbenchId ?? ''
  loading.value = true
  error.value = ''
  try {
    const result = await listWorkbenchesWithGateway()
    const list = result.items
    localOnly.value = result.localOnly
    rawItems.value = list.map((item: WorkbenchSummary): DeviceItem => ({
      id: item.id,
      name: item.name,
      online: item.online,
      // 设备接口没有项目数，先不展示假数据；接上项目统计后再补。
      meta: item.online
        ? `在线 · ${relativeTime(item.lastSeenAt)}`
        : `${relativeTime(item.lastSeenAt)}在线`,
      icon: 'monitor',
    }))
    normalizeSelection()
  } catch (value) {
    error.value = value instanceof Error ? value.message : '无法获取工作台列表，请检查网络后重试'
  } finally {
    loading.value = false
  }
}

function reload(): void {
  void load()
}

onShow(() => {
  void load()
})

function back(): void {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/sessions/index' }),
  })
}

function select(item: DeviceRow): void {
  if (localOnly.value) {
    uni.reLaunch({ url: '/pages/sessions/index' })
    return
  }
  selectedId.value = item.id
  uni.showToast({ title: `已切换到 ${item.name}`, icon: 'none' })
}

function rename(item: DeviceRow): void {
  uni.showModal({
    title: '工作台备注',
    editable: true,
    placeholderText: '例如 我的台式机',
    content: item.alias,
    confirmText: '保存',
    success: (res) => {
      if (!res.confirm) return
      setWorkbenchAlias([item.id, item.raw], res.content ?? '')
      aliasVersion.value += 1
    },
  })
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

      <view v-if="loading" class="device-state">
        <text class="pw-meta">正在读取工作台…</text>
      </view>
      <view v-else-if="error" class="device-state">
        <text class="pw-meta">{{ error }}</text>
        <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="reload">
          重试
        </view>
      </view>
      <view v-else-if="items.length === 0" class="device-state">
        <text class="device-empty-title">还没有工作台</text>
        <text class="pw-meta">在电脑端开启手机远程后，用配对码添加。</text>
      </view>
      <view v-else>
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
            <view class="pw-meta-row">
              <text class="pw-meta">{{ item.meta }}</text>
              <text v-if="item.alias" class="pw-raw">{{ item.raw }}</text>
            </view>
          </view>
          <view class="pw-edit" role="button" aria-label="修改备注" @tap.stop="rename(item)">
            <AppIcon name="edit" :size="18" tone="muted" />
          </view>
          <view v-if="selectedId === item.id" class="pw-check">
            <AppIcon name="check" :size="14" :stroke-width="2.4" tone="white" />
          </view>
          <view v-else class="pw-offline-dot" :aria-label="item.online ? '在线' : '离线'" />
        </view>
      </view>

      <view class="pw-btn is-ghost is-block" style="margin-top: 32rpx" role="button" @tap="addDevice">
        <AppIcon name="plus" :size="18" tone="green" />
        <text>添加工作台</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
/* 空态、加载、出错共用一段：居中留白，避免列表只剩半截。 */
.device-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 16rpx;
  padding: 120rpx 40rpx 0;
}

.device-empty-title {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--ink);
}

/* 备注按钮只改名字，不触发整行选中，所以模板里必须 @tap.stop。 */
.pw-edit {
  flex: none;
  width: 64rpx;
  height: 64rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
}

.pw-device-card .pw-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 状态和机器名各占一段：机器名太长时自己省略，不能把「在线 · 刚刚」挤成半个字换行。 */
.pw-meta-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  margin-top: 6rpx;
  min-width: 0;
}

.pw-meta-row .pw-meta {
  margin: 0;
  flex: none;
}

.pw-raw {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 24rpx;
  color: var(--faint);
}
</style>