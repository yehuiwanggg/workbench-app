<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import WorkbenchCard from './components/WorkbenchCard.vue'
import WorkbenchAliasSheet from './components/WorkbenchAliasSheet.vue'
import DeviceWorkbenchPanel from './components/DeviceWorkbenchPanel.vue'
import { useWorkbenches } from './useWorkbenches'
import { useSession } from '@/stores/session'
import { relativeTime } from '@/utils/format'
import type { TabKey } from '@/types/navigation'

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{ navigate: [tab: TabKey] }>()

const session = useSession()
const deviceRef = ref<InstanceType<typeof DeviceWorkbenchPanel> | null>(null)
const confirmState = ref<{
  title: string
  content: string
  confirmText: string
  danger: boolean
  action: () => void
} | null>(null)
const {
  rows,
  loading,
  error,
  onlineCount,
  currentId,
  editing,
  aliasDraft,
  available,
  bindingId,
  bindError,
  bindExisting,
  removingId,
  removeError,
  removeWorkbench,
  disconnectingId,
  disconnectError,
  disconnectWorkbench,
  label,
  metaText,
  openRename,
  cancelRename,
  saveRename,
  load,
  select,
} = useWorkbenches()

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const initial = computed(() => {
  const name = session.account?.displayName || session.account?.username || 'W'
  return name.slice(0, 1).toUpperCase()
})

function openWorkbench(row: Parameters<typeof select>[0]): void {
  select(row)
  emit('navigate', 'sessions')
}

async function onBind(workbench: Parameters<typeof bindExisting>[0]): Promise<void> {
  const bound = await bindExisting(workbench)
  if (!bound) return
  uni.showToast({ title: '已恢复工作台', icon: 'none' })
  emit('navigate', 'sessions')
}

function removeWithConfirm(name: string, workbenchId: string): void {
  if (removingId.value !== '') return
  confirmState.value = {
    title: '删除工作台？',
    content: `「${name}」从账号下删除后，已配对的手机会失去访问权限。`,
    confirmText: '删除',
    danger: true,
    action: () => {
      void removeWorkbench(workbenchId).then((removed) => {
        if (removed) uni.showToast({ title: '已删除', icon: 'none' })
      })
    },
  }
}

function disconnectWithConfirm(name: string, row: Parameters<typeof select>[0]): void {
  if (disconnectingId.value !== '') return
  confirmState.value = {
    title: '断开本台电脑？',
    content: `仅在这台手机上断开「${name}」：电脑端工作台仍保留在账号下，之后可在「账号下的工作台」重新连接；其他手机不受影响。`,
    confirmText: '断开',
    danger: false,
    action: () => {
      void disconnectWorkbench(row.binding.id).then((done) => {
        if (done) uni.showToast({ title: '已断开', icon: 'none' })
      })
    },
  }
}

function confirmCurrent(): void {
  const action = confirmState.value?.action
  confirmState.value = null
  action?.()
}

function setAliasDraft(value: string): void {
  aliasDraft.value = value
}

onMounted(() => {
  if (props.active) void load()
})

watch(() => props.active, (active) => {
  if (active) void load()
})

function refresh(): void {
  void load()
  void deviceRef.value?.refresh()
}

defineExpose({ refresh })
</script>

<template>
  <view class="pw-page with-tabbar">
    <view class="pw-page-head top-row">
      <view class="top-copy">
        <text class="pw-eyebrow">{{ greeting }}，{{ session.account?.displayName || session.account?.username }}</text>
        <text class="pw-page-title">工作台</text>
      </view>
      <view class="head-actions">
        <view class="avatar" role="button" aria-label="打开我的" @tap="emit('navigate', 'profile')">{{ initial }}</view>
      </view>
    </view>

    <view v-if="loading" class="list">
      <view v-for="n in 2" :key="n" class="wb-skeleton">
        <view class="skeleton-icon pw-skeleton" />
        <view class="skeleton-copy">
          <view class="skeleton-title pw-skeleton" />
          <view class="skeleton-sub pw-skeleton" />
        </view>
      </view>
    </view>

    <view v-else-if="error" class="state-block">
      <view class="state-mark"><AppIcon name="alert" :size="26" tone="orange" /></view>
      <text class="state-title">没连上控制面</text>
      <text class="state-text">{{ error }}</text>
      <view class="pw-btn is-ghost state-btn" role="button" @tap="load">重试</view>
    </view>

    <template v-else>
      <view v-if="rows.length > 0" class="list section-block">
        <view class="list-head">
          <text class="section-title">我的工作台</text>
          <text class="section-count">{{ onlineCount }} / {{ rows.length }} 在线</text>
        </view>
        <WorkbenchCard
          v-for="row in rows"
          :key="row.binding.id"
          :row="row"
          :label="label(row)"
          :meta="metaText(row)"
          :current="row.binding.id === currentId"
          @open="openWorkbench(row)"
          @rename="openRename(row)"
          @disconnect="disconnectWithConfirm(label(row), row)"
          @remove="removeWithConfirm(label(row), row.binding.id)"
        />
      </view>

      <view v-if="available.length" class="discover">
        <view class="list-head">
          <text class="section-title">账号下的工作台</text>
          <text class="section-count">{{ available.length }} 台</text>
        </view>
        <view
          v-for="wb in available"
          :key="wb.id"
          class="wb-discover"
          role="button"
          @tap="onBind(wb)"
        >
          <view class="wb-dot" :class="{ 'is-online': wb.relayOnline }" />
          <view class="wb-discover-copy">
            <text class="wb-discover-name">{{ wb.name }}</text>
            <text class="wb-discover-meta">
              {{ wb.online ? '心跳正常' : wb.lastSeenAt ? `最后心跳 ${relativeTime(wb.lastSeenAt)}` : '暂无心跳' }}
              · {{ wb.relayOnline == null ? '中继未知' : wb.relayOnline ? '中继在线' : '中继离线' }} · 网关待验证
            </text>
          </view>
          <view class="wb-discover-actions">
            <text class="wb-discover-action">{{ bindingId === wb.id ? '连接中…' : '连接' }}</text>
            <view
              class="wb-discover-remove"
              role="button"
              aria-label="删除工作台"
              @tap.stop="removeWithConfirm(wb.name, wb.id)"
            >
              <AppIcon name="trash" :size="15" :stroke-width="1.9" tone="muted" />
            </view>
          </view>
        </view>
        <text v-if="bindError" class="wb-discover-error">{{ bindError }}</text>
        <text v-if="removeError" class="wb-discover-error">{{ removeError }}</text>
        <text v-if="disconnectError" class="wb-discover-error">{{ disconnectError }}</text>
      </view>

      <DeviceWorkbenchPanel
        v-if="rows.length > 0"
        ref="deviceRef"
        :active="active"
      />

      <view
        v-if="rows.length === 0 && available.length === 0"
        class="state-block"
      >
        <view class="empty-illustration">
          <view class="empty-screen">
            <view class="empty-line" />
            <view class="empty-line short" />
          </view>
          <view class="empty-stand" />
        </view>
        <text class="state-title">还没有工作台</text>
        <text class="state-text">在电脑端「设置 → 手机」登录同一账号并注册这台电脑，工作台会自动出现在「账号下的工作台」里。</text>
      </view>
    </template>

    <WorkbenchAliasSheet
      :visible="editing !== null"
      :value="aliasDraft"
      @update:value="setAliasDraft"
      @cancel="cancelRename"
      @save="saveRename(editing)"
    />
    <AppConfirmDialog
      :visible="confirmState !== null"
      :title="confirmState?.title || ''"
      :content="confirmState?.content || ''"
      :confirm-text="confirmState?.confirmText || '确定'"
      :danger="confirmState?.danger === true"
      @confirm="confirmCurrent"
      @cancel="confirmState = null"
    />
  </view>
</template>

<style scoped lang="scss">
.top-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-top: 24rpx;
  margin-bottom: 28rpx;
}

.top-copy {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.avatar {
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  background: var(--primary);
  color: #ffffff;
  font-size: var(--text-lg);
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 18rpx var(--primary-glow);
}

.list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.section-block {
  margin-bottom: 28rpx;
}

.list-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 0 4rpx 6rpx;
}

.section-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink-2);
}

.section-count {
  font-size: var(--text-xs);
  color: var(--muted);
}

.discover {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-bottom: 28rpx;
}

.wb-discover {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 26rpx 28rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
}

.wb-discover:active {
  background: var(--primary-soft);
}

.wb-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: var(--muted);
  flex: none;
}

.wb-dot.is-online {
  background: var(--green, #2f9e63);
}

.wb-discover-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.wb-discover-name {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--ink-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-discover-meta {
  font-size: var(--text-xs);
  color: var(--muted);
}

.wb-discover-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.wb-discover-remove {
  width: 52rpx;
  height: 52rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
}

.wb-discover-remove:active {
  background: var(--surface-3);
}

.wb-discover-action {
  flex: none;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--primary);
}

.wb-discover-error {
  font-size: var(--text-xs);
  color: var(--danger, #d64545);
}

.state-block {
  margin-top: 96rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 0 32rpx;
  text-align: center;
}

.state-mark {
  width: 96rpx;
  height: 96rpx;
  border-radius: 28rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--orange-soft);
}

.state-title {
  font-size: var(--text-lg);
  font-weight: 650;
}

.state-text {
  max-width: 560rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.state-btn {
  width: 320rpx;
  margin-top: 16rpx;
}

.empty-illustration {
  width: 200rpx;
  height: 160rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 8rpx;
}

.empty-screen {
  width: 180rpx;
  height: 112rpx;
  border: 3rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14rpx;
  padding: 0 28rpx;
}

.empty-line {
  height: 10rpx;
  border-radius: 6rpx;
  background: var(--surface-3);
}

.empty-line.short {
  width: 58%;
}

.empty-stand {
  width: 64rpx;
  height: 22rpx;
  border-radius: 0 0 10rpx 10rpx;
  background: var(--line);
}

.wb-skeleton {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 30rpx;
  border: 1rpx solid var(--line);
  border-radius: 34rpx;
  background: var(--surface);
}

.skeleton-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  flex: none;
}

.skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.skeleton-title {
  width: 42%;
  height: 28rpx;
}

.skeleton-sub {
  width: 64%;
  height: 22rpx;
}
</style>
