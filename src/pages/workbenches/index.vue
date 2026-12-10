<script setup lang="ts">
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import { ApiError } from '@/api/http'
import { confirmPairingByCode } from '@/api/workbenches'
import { detectDeviceName, loadOrCreateDeviceIdentity, loadPairing, savePairing } from '@/services/device-identity'
import {
  checkWorkbenchConnection,
  listWorkbenchesWithGateway,
  type WorkbenchConnection,
} from '@/services/workbench-connection'
import type { WorkbenchSummary } from '@/types/control-plane'
import { workbenchLabel, getWorkbenchAlias, setWorkbenchAlias } from '@/services/workbench-alias'
import { relativeTime } from '@/utils/format'
import { useSession } from '@/stores/session'

const session = useSession()
const items = ref<WorkbenchSummary[]>([])
const loading = ref(true)
const error = ref('')
const loadedOnce = ref(false)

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

const onlineCount = computed(() => items.value.filter((item) => isOnline(item)).length)

/**
 * 当前配对的这台机器以本机网关为准：手机能不能用它，取决于网关和桌面 bridge，
 * 而不是控制面最后一次心跳。其余工作台仍按控制面的心跳时间展示。
 */
const link = ref<WorkbenchConnection | null>(null)
const pairedId = ref(loadPairing()?.workbenchId ?? '')
// 列表只来自网关时（控制面还没登记这台机器），卡片动作显示「使用中」而不是「配对」。
const localOnly = ref(false)

function isOnline(item: WorkbenchSummary): boolean {
  if (item.id === pairedId.value && link.value !== null) return link.value.online
  return item.online
}

async function refreshLink(): Promise<void> {
  link.value = await checkWorkbenchConnection()
}

// 备注存在本地存储里，不是响应式数据；保存后 +1 让卡片名称重新计算一次。
const aliasTick = ref(0)

// 备注编辑用一个轻量浮层，不用 showModal：原生弹窗的 content 会当正文显示，没法预填输入框。
const editingId = ref('')
const aliasDraft = ref('')

function label(item: WorkbenchSummary): string {
  void aliasTick.value
  return workbenchLabel(item.id, item.name)
}

function isEditing(item: WorkbenchSummary): boolean {
  return editingId.value === item.id
}

/** 状态行拼成一整段文本：<text> 里再嵌 <text> 时 app-plus 会换行，拆行后单行省略失效。 */
function metaText(item: WorkbenchSummary): string {
  if (isOnline(item)) return '正在运行'
  if (item.id === pairedId.value && link.value !== null) return '本机网关未连接'
  return `上次在线 ${relativeTime(item.lastSeenAt)}`
}

function openRename(item: WorkbenchSummary): void {
  editingId.value = item.id
  aliasDraft.value = getWorkbenchAlias([item.id, item.name])
}

function cancelRename(): void {
  editingId.value = ''
  aliasDraft.value = ''
}

function saveRename(item: WorkbenchSummary | null): void {
  if (!item) return
  setWorkbenchAlias([item.id, item.name], aliasDraft.value)
  aliasTick.value += 1
  cancelRename()
}

const editing = computed(() => items.value.find((item) => item.id === editingId.value) ?? null)

// 新增工作台只认电脑端显示的 6 位配对码：手机不必先在列表里找到那台机器，
// 控制面会在账号名下的待确认配对里按码匹配。
const adding = ref(false)
const codeDraft = ref('')
const deviceDraft = ref('')
const addBusy = ref(false)
const addError = ref('')

const canAdd = computed(
  () => /^\d{6}$/.test(codeDraft.value) && deviceDraft.value.trim().length > 0 && !addBusy.value,
)

function openAdd(): void {
  adding.value = true
  codeDraft.value = ''
  deviceDraft.value = detectDeviceName()
  addError.value = ''
}

function cancelAdd(): void {
  if (addBusy.value) return
  adding.value = false
  addError.value = ''
}

function onCodeInput(event: Event): void {
  const detail = (event as unknown as { detail: { value: string } }).detail
  codeDraft.value = detail.value.replace(/\D/g, '').slice(0, 6)
}

async function submitAdd(): Promise<void> {
  if (!canAdd.value) return
  addBusy.value = true
  addError.value = ''
  try {
    const paired = await confirmPairingByCode({
      code: codeDraft.value,
      deviceName: deviceDraft.value.trim(),
      devicePublicKey: loadOrCreateDeviceIdentity().publicKey,
    })
    savePairing({
      deviceId: paired.device.id,
      deviceName: paired.device.name,
      workbenchId: paired.workbench.id,
      workbenchName: paired.workbench.name,
      pairedAt: new Date().toISOString(),
    })
    pairedId.value = paired.workbench.id
    adding.value = false
    uni.showToast({ title: '已添加工作台', icon: 'none' })
    // 落点和卡片上的「配对」保持一致：配对完直接进会话列表。
    uni.reLaunch({ url: '/pages/sessions/index' })
  } catch (value) {
    addError.value =
      value instanceof ApiError || value instanceof Error ? value.message : '添加失败，请稍后再试'
  } finally {
    addBusy.value = false
  }
}

async function load(): Promise<void> {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  error.value = ''
  if (!loadedOnce.value) loading.value = true
  try {
    const [result] = await Promise.all([listWorkbenchesWithGateway(), refreshLink()])
    items.value = result.items
    localOnly.value = result.localOnly
    loadedOnce.value = true
  } catch (value) {
    if (value instanceof ApiError && value.statusCode === 401) {
      uni.reLaunch({ url: '/pages/login/index' })
      return
    }
    error.value =
      value instanceof Error ? value.message : '无法获取工作台列表，请检查网络后重试'
  } finally {
    loading.value = false
  }
}

function openPair(item: WorkbenchSummary): void {
  // uni 路由会对整串 URL 再做一次 encodeURI，这里不能提前 encodeURIComponent，
  // 否则中文名会被二次编码（H5 地址栏出现 %25E6…），App 端解析也会不一致。
  uni.navigateTo({
    url: `/pages/pair/index?workbenchId=${item.id}&name=${item.name}`,
  })
}

function isPaired(item: WorkbenchSummary): boolean {
  return item.id === (loadPairing()?.workbenchId ?? '')
}

function openWorkbench(item: WorkbenchSummary): void {
  // 本机这一条就是当前在用的机器，点它直接回会话，不需要再配对。
  if (localOnly.value) {
    uni.reLaunch({ url: '/pages/sessions/index' })
    return
  }
  // 已配对的工作台直接进入会话列表（这是用户真正要用的入口），未配对才去配对。
  if (isPaired(item)) {
    uni.reLaunch({ url: '/pages/sessions/index' })
    return
  }
  openPair(item)
}

function openProfile(): void {
  uni.reLaunch({ url: '/pages/profile/index' })
}

onShow(() => {
  load()
})

onPullDownRefresh(async () => {
  await load()
  uni.stopPullDownRefresh()
})
</script>

<template>
  <view class="pw-screen">
    <AppStatusBar />
    <view class="pw-page with-tabbar">
      <view class="pw-page-head top-row">
        <view class="top-copy">
          <text class="pw-eyebrow">{{ greeting }}，{{ session.account?.displayName || session.account?.username }}</text>
          <text class="pw-page-title">工作台</text>
        </view>
        <view class="head-actions">
          <view class="pw-icon-btn is-surface" role="button" aria-label="添加工作台" @tap="openAdd">
            <AppIcon name="plus" :size="20" tone="ink" />
          </view>
          <view class="avatar" @tap="openProfile">{{ initial }}</view>
        </view>
      </view>

      <view v-if="loading" class="list">
        <view v-for="n in 2" :key="n" class="card wb-card skeleton-card">
          <view class="skeleton-line skeleton-title" />
          <view class="skeleton-line skeleton-meta" />
        </view>
      </view>

      <view v-else-if="error" class="state-block">
        <view class="state-mark state-mark-warn">!</view>
        <text class="state-title">没连上控制面</text>
        <text class="state-text">{{ error }}</text>
        <button class="btn btn-ghost state-btn" @tap="load">重试</button>
      </view>

      <view v-else-if="items.length === 0" class="state-block">
        <view class="empty-illustration">
          <view class="empty-screen">
            <view class="empty-line" />
            <view class="empty-line short" />
          </view>
          <view class="empty-stand" />
        </view>
        <text class="state-title">还没有工作台</text>
        <text class="state-text">在电脑端登录同一账号并开启手机远程，再用配对码添加。</text>
        <button class="btn btn-primary state-btn" @tap="openAdd">添加工作台</button>
      </view>

      <view v-else class="list">
        <view class="list-head">
          <text class="section-title">全部工作台</text>
          <text class="section-count">{{ onlineCount }} / {{ items.length }} 在线</text>
        </view>
        <view
          v-for="item in items"
          :key="item.id"
          class="card wb-card"
          hover-class="wb-card-press"
          @tap="openWorkbench(item)"
        >
          <view class="wb-icon"><AppIcon name="monitor" :size="24" tone="green" /></view>
          <view class="wb-main">
            <text class="wb-name">{{ label(item) }}</text>
            <view class="wb-meta-row">
              <text class="wb-meta">{{ metaText(item) }}</text>
              <view class="pill" :class="isOnline(item) ? 'pill-green' : 'pill-grey'">
                <view class="dot" :class="isOnline(item) ? 'dot-online' : 'dot-offline'" />
                {{ isOnline(item) ? '在线' : '离线' }}
              </view>
            </view>
          </view>
          <view class="wb-edit" role="button" aria-label="修改备注" @tap.stop="openRename(item)">
            <AppIcon name="edit" :size="16" tone="muted" />
          </view>
          <view class="wb-action">
            <text class="wb-action-text" :class="{ 'is-paired': isPaired(item) || localOnly }">
              {{ localOnly ? '使用中' : isPaired(item) ? '已配对' : '配对' }}
            </text>
            <AppIcon
              v-if="!localOnly && !isPaired(item)"
              name="chevron-right"
              :size="16"
              tone="faint"
            />
          </view>
        </view>
      </view>
    </view>

    <view v-if="editing" class="alias-mask" @tap="cancelRename">
      <view class="alias-sheet" @tap.stop>
        <text class="alias-title">工作台备注</text>
        <input
          v-model="aliasDraft"
          class="alias-input"
          :maxlength="24"
          placeholder="例如 我的台式机"
          focus
          confirm-type="done"
          @confirm="saveRename(editing)"
        />
        <view class="alias-actions">
          <view class="alias-btn" role="button" @tap="cancelRename">取消</view>
          <view class="alias-btn is-primary" role="button" @tap="saveRename(editing)">保存</view>
        </view>
      </view>
    </view>

    <view v-if="adding" class="alias-mask" @tap="cancelAdd">
      <view class="alias-sheet" @tap.stop>
        <text class="alias-title">添加工作台</text>
        <input
          class="alias-input"
          type="number"
          :value="codeDraft"
          :maxlength="6"
          placeholder="电脑上显示的 6 位配对码"
          focus
          confirm-type="done"
          @input="onCodeInput"
        />
        <input
          v-model="deviceDraft"
          class="alias-input"
          :maxlength="32"
          placeholder="设备名称"
          confirm-type="done"
        />
        <text v-if="addError" class="alias-error">{{ addError }}</text>
        <view class="alias-actions">
          <view class="alias-btn" role="button" @tap="cancelAdd">取消</view>
          <view
            class="alias-btn is-primary"
            :class="{ 'is-disabled': !canAdd }"
            role="button"
            @tap="submitAdd"
          >
            {{ addBusy ? '添加中…' : '添加' }}
          </view>
        </view>
      </view>
    </view>

    <AppTabbar active="workbenches" />
  </view>
</template>

<style scoped lang="scss">
.top-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-top: 32rpx;
  margin-bottom: 48rpx;
}

.top-copy {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.avatar {
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  background: var(--primary);
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.list-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 6rpx;
}

.section-title {
  font-size: 27rpx;
  font-weight: 600;
  color: var(--ink-2);
}

.section-count {
  font-size: 23rpx;
  color: var(--muted);
}

.wb-card {
  padding: 32rpx 28rpx;
  display: flex;
  align-items: center;
  gap: 20rpx;
  transition: transform 160ms;
}

.wb-card-press {
  transform: scale(0.99);
}

.wb-icon {
  flex: none;
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-2);
}

.wb-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  min-width: 0;
}

.wb-name {
  min-width: 0;
  font-size: 32rpx;
  font-weight: 600;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  min-width: 0;
}

.wb-meta {
  flex: 1;
  min-width: 0;
  font-size: 23rpx;
  color: var(--muted);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 备注按钮只改名字，不触发整行进入会话，所以模板里必须 @tap.stop。 */
.wb-edit {
  flex: none;
  width: 56rpx;
  height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
}

.wb-action {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-height: 64rpx;
  padding-left: 12rpx;
}

.wb-action-text {
  font-size: 25rpx;
  color: var(--ink-2);
}

.wb-action-text.is-paired {
  color: var(--green);
  font-weight: 600;
}

/* 备注编辑浮层：底部弹出，避免原生弹窗把备注当正文显示。 */
.alias-mask {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: flex-end;
  background: rgba(18, 24, 21, 0.28);
}

.alias-sheet {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 36rpx 36rpx calc(36rpx + env(safe-area-inset-bottom));
  border-radius: 32rpx 32rpx 0 0;
  background: var(--surface);
}

.alias-title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ink);
}

.alias-input {
  height: 96rpx;
  padding: 0 24rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
  font-size: 30rpx;
  color: var(--ink);
}

.alias-actions {
  display: flex;
  gap: 20rpx;
}

.alias-btn {
  flex: 1;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
  font-size: 29rpx;
  color: var(--ink-2);
}

.alias-btn.is-primary {
  background: var(--primary);
  color: #ffffff;
  font-weight: 600;
}

.alias-btn.is-disabled {
  opacity: 0.45;
}

.alias-error {
  font-size: 24rpx;
  color: #b4453a;
  margin-top: -8rpx;
}

.state-block {
  margin-top: 120rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 20rpx;
  padding: 0 40rpx;
}

.state-mark {
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40rpx;
  font-weight: 600;
}

.state-mark-warn {
  background: var(--orange-soft);
  color: var(--orange);
}

.state-title {
  font-size: 34rpx;
  font-weight: 600;
}

.state-text {
  font-size: 25rpx;
  color: var(--muted);
  line-height: 1.6;
  max-width: 560rpx;
}

.state-btn {
  margin-top: 16rpx;
  width: 260rpx;
  height: 84rpx;
  line-height: 84rpx;
  font-size: 28rpx;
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

.skeleton-card {
  height: 148rpx;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 18rpx;
}

.skeleton-line {
  height: 22rpx;
  border-radius: 8rpx;
  background: linear-gradient(90deg, var(--surface-3), var(--surface-2), var(--surface-3));
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite linear;
}

.skeleton-title {
  width: 42%;
}

.skeleton-meta {
  width: 64%;
  height: 18rpx;
}

@keyframes shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-line {
    animation: none;
  }
}
</style>
