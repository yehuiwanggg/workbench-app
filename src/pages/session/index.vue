<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import ChatPicker, { type PickerOption } from '@/components/ChatPicker.vue'
import {
  cancelGatewaySession,
  GatewayError,
  getGatewayHealth,
  getGatewayPermissionCatalog,
  getGatewaySessionState,
  listGatewayModels,
  listGatewaySessions,
  promptGatewaySession,
  readGatewayTimeline,
  selectGatewaySessionModel,
  setGatewaySessionPermission,
  type GatewayTimelineItem,
} from '@/api/gateway'
import { loadPairing } from '@/services/device-identity'
import { checkWorkbenchConnection, describeConnectionError } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'

interface ChatItem {
  key: string
  role: 'user' | 'assistant' | 'note'
  text: string
}

/**
 * 权限预置的中文名和一句话说明。DSH 目录给的是部署配置里的英文 name/description，
 * 直接铺到手机界面上像一串配置项，这里按 value 换成用户能读的文案。
 */
const PERMISSION_LABELS: Record<string, string> = {
  'read-only': '只读',
  'workspace-write': '工作区写入',
  'danger-full-access': '完全权限',
  auto: '自动审查',
  custom: '自定义',
}

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  'read-only': '只能读文件和运行只读命令',
  'workspace-write': '工作区内可写，越界操作需要审批',
  'danger-full-access': '文件读写不受限制，也不再弹审批',
  auto: '越界操作交给自动审查判断',
}

const session = useSession()
const sessionId = ref('')
const title = ref('会话')
const subtitle = ref('本机工作台')
const messages = ref<ChatItem[]>([])
const cursor = ref<number | null>(null)
const running = ref(false)
const loading = ref(true)
const sending = ref(false)
const error = ref('')
const anchor = ref('')
// 能否操作这台工作台：头部在线点、输入框和两个 chip 都看这一个状态。
const online = ref(true)

const picker = ref<'' | 'model' | 'permission'>('')
const modelOptions = ref<PickerOption[]>([])
const permissionOptions = ref<PickerOption[]>([])
const modelLabel = ref('默认模型')
const permissionCurrent = ref('')
const permissionDefault = ref<string | null>(null)
const currentModel = ref<{ provider: string; model: string } | null>(null)

const permissionLabel = computed(() => {
  if (permissionCurrent.value === '') return '默认权限'
  // chip 必须和下拉里的名字一致，否则用户在两个地方看到两个叫法。
  const loaded = permissionOptions.value.find((item) => item.value === permissionCurrent.value)
  return loaded?.label ?? PERMISSION_LABELS[permissionCurrent.value] ?? permissionCurrent.value
})

const pickerOptions = computed(() => (picker.value === 'model' ? modelOptions.value : permissionOptions.value))
const pickerCurrent = computed(() => {
  if (picker.value === 'permission') return permissionCurrent.value
  const model = currentModel.value
  return model === null ? '' : `${model.provider}\u0000${model.model}`
})

let loaded = false
let polling = false
let pollTimer: ReturnType<typeof setInterval> | null = null

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  sessionId.value = String(raw?.id ?? '')
  if (sessionId.value === '') {
    error.value = '缺少会话 id'
    loading.value = false
    return
  }
  void load()
})

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (loaded) {
    void refresh()
    startPolling()
  }
  void refreshConnection()
})

onHide(stopPolling)
onUnload(stopPolling)

function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || '本机'
}

function toChatItems(items: GatewayTimelineItem[]): ChatItem[] {
  const result: ChatItem[] = []
  items.forEach((item, index) => {
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (text === '') return
    const key = `${item.seq ?? index}-${item.kind}`
    if (item.kind === 'user' || item.kind === 'assistant') {
      result.push({ key, role: item.kind, text })
      return
    }
    if (item.kind === 'approval') {
      result.push({ key, role: 'note', text: `等待桌面端审批：${text}` })
    }
  })
  return result
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [state, timeline, meta] = await Promise.all([
      getGatewaySessionState(sessionId.value),
      readGatewayTimeline(sessionId.value),
      Promise.all([getGatewayHealth(), listGatewaySessions()]).catch(() => null),
    ])
    messages.value = toChatItems(timeline.items)
    cursor.value = timeline.cursor ?? state.cursor
    running.value = state.running
    if (meta) {
      const [health, sessions] = meta
      online.value = health.bridge.available
      const summary = sessions.find((item) => item.id === sessionId.value)
      title.value = summary?.title || '新会话'
      subtitle.value = `${workbenchLabel(
      health.workbench.id,
      health.workbench.name,
      loadPairing()?.workbenchId ?? '',
    )} · ${projectName(summary?.cwd || '')}`
      currentModel.value = summary?.model ?? null
      permissionCurrent.value = summary?.permission ?? ''
      refreshModelLabel()
    }
    loaded = true
    await scrollToBottom()
    startPolling()
    void loadCatalogs()
  } catch (cause) {
    error.value = describeConnectionError(cause)
  } finally {
    loading.value = false
  }
}

async function refresh(force = false): Promise<void> {
  if (!loaded || polling) return
  polling = true
  try {
    const state = await getGatewaySessionState(sessionId.value)
    const changed = force || state.cursor !== cursor.value
    if (changed) {
      const timeline = await readGatewayTimeline(sessionId.value)
      messages.value = toChatItems(timeline.items)
      cursor.value = timeline.cursor ?? state.cursor
      await scrollToBottom()
    }
    running.value = state.running
  } catch {
    // 轮询失败保持上一帧内容，不打断阅读。
  } finally {
    polling = false
  }
}

function startPolling(): void {
  stopPolling()
  pollTimer = setInterval(() => void refresh(), 2000)
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function toast(titleText: string): void {
  uni.showToast({ title: titleText, icon: 'none' })
}

function refreshModelLabel(): void {
  const model = currentModel.value
  if (model === null) {
    modelLabel.value = '默认模型'
    return
  }
  const found = modelOptions.value.find((item) => item.value === `${model.provider}\u0000${model.model}`)
  modelLabel.value = found ? found.label : model.model
}

async function refreshConnection(): Promise<void> {
  const connection = await checkWorkbenchConnection()
  online.value = connection.online
}

/**
 * 目录一次取回缓存住：模型目录会走一次上游探测，权限目录跟着插件挂载变化，
 * 都不适合在每次开下拉时现拉。
 */
async function loadCatalogs(): Promise<void> {
  const tasks: Array<Promise<unknown>> = []
  if (modelOptions.value.length === 0) {
    tasks.push(listGatewayModels().then((models) => {
      modelOptions.value = models.map((item) => ({
        value: `${item.provider}\u0000${item.model}`,
        label: item.name,
        // 模型按 provider 分组，组标题显示一次，避免每行都重复一遍 provider 名。
        ...(item.providerName ? { group: item.providerName } : {}),
      }))
      refreshModelLabel()
    }).catch(() => {
      // 模型目录拉不到不影响聊天，打开下拉时会再试一次。
    }))
  }
  if (permissionOptions.value.length === 0) {
    tasks.push(getGatewayPermissionCatalog().then((catalog) => {
      permissionDefault.value = catalog.defaultPreset
      permissionOptions.value = catalog.options.map((option) => ({
        value: option.value,
        label: PERMISSION_LABELS[option.value] ?? option.name,
        ...(PERMISSION_DESCRIPTIONS[option.value] ? { description: PERMISSION_DESCRIPTIONS[option.value] } : {}),
      }))
    }).catch(() => {
      // 权限插件没挂载时目录为空，下拉里会显示空提示。
    }))
  }
  await Promise.all(tasks)
}

async function openPicker(kind: 'model' | 'permission'): Promise<void> {
  // 切换模型/权限都要写回桌面端，离线时做不了，直接给原因而不是打开一个空面板。
  if (!online.value) {
    toast('工作台离线，暂时不能修改')
    return
  }
  picker.value = kind
  const empty = kind === 'model' ? modelOptions.value.length === 0 : permissionOptions.value.length === 0
  if (empty) await loadCatalogs()
}

function closePicker(): void {
  picker.value = ''
}

async function chooseOption(value: string): Promise<void> {
  if (picker.value === 'model') {
    await applyModel(value)
    return
  }
  if (picker.value === 'permission') {
    await applyPermission(value)
  }
}

async function applyModel(value: string): Promise<void> {
  const [provider, model] = value.split('\u0000')
  if (!provider || !model) return
  picker.value = ''
  try {
    const result = await selectGatewaySessionModel(sessionId.value, { provider, model })
    currentModel.value = { provider: result.selected.provider, model: result.selected.model }
    refreshModelLabel()
  } catch (cause) {
    toast(cause instanceof Error ? cause.message : '切换模型失败')
  }
}

/**
 * 手机端权限和桌面完全同源：写进会话的权限事件，桌面端立刻读到同一份。
 * 完全权限和自动审查会放宽沙箱与审批，动手前必须让用户再确认一次。
 */
async function applyPermission(value: string): Promise<void> {
  picker.value = ''
  if (value === permissionCurrent.value) return
  if (value === 'danger-full-access' || value === 'auto') {
    const confirmed = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: value === 'auto' ? '切换到自动审查？' : '切换到完全权限？',
        content: value === 'auto'
          ? '越界操作改由自动审查判断，不再逐条询问你。'
          : '本机文件读写不再受沙箱限制，危险操作也不再逐条审批。',
        confirmText: '切换',
        cancelText: '取消',
        confirmColor: '#b8433d',
        success: (result) => resolve(result.confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return
  }
  try {
    const result = await setGatewaySessionPermission(sessionId.value, value)
    permissionCurrent.value = result.current
  } catch (cause) {
    toast(cause instanceof Error ? cause.message : '切换权限失败')
  }
}

/**
 * 连续的多条 assistant 事件其实是同一轮回复被切成了多段，
 * 只在第一段挂一次说话人标记，避免每条都重复头像和名字。
 */
function startsAssistantRun(index: number): boolean {
  const prev = messages.value[index - 1]
  return !prev || prev.role !== 'assistant'
}

async function scrollToBottom(): Promise<void> {
  anchor.value = ''
  await nextTick()
  anchor.value = 'chat-bottom'
}

async function send(text: string): Promise<void> {
  if (sending.value) return
  // 离线时先把话拦住，不然要等十几秒超时才知道发不出去。
  if (!online.value) {
    toast('工作台离线，暂时不能发送')
    return
  }
  sending.value = true
  const optimistic: ChatItem = { key: `local-${Date.now()}`, role: 'user', text }
  messages.value = [...messages.value, optimistic]
  await scrollToBottom()
  try {
    await promptGatewaySession(sessionId.value, text)
    await new Promise((resolve) => setTimeout(resolve, 280))
    await refresh(true)
  } catch (cause) {
    messages.value = messages.value.filter((item) => item.key !== optimistic.key)
    // 网关连不上时同步把输入区置灰，用户不用反复点发送试。
    if (cause instanceof GatewayError && cause.statusCode === 0) online.value = false
    uni.showToast({ title: cause instanceof Error ? cause.message : '发送失败', icon: 'none' })
  } finally {
    sending.value = false
  }
}

async function stop(): Promise<void> {
  try {
    await cancelGatewaySession(sessionId.value)
    await refresh(true)
  } catch (cause) {
    uni.showToast({ title: cause instanceof Error ? cause.message : '停止失败', icon: 'none' })
  }
}

function back(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function more(): void {
  uni.showActionSheet({
    itemList: ['刷新会话', '回到会话列表'],
    success: (res) => {
      if (res.tapIndex === 0) void refresh(true)
      if (res.tapIndex === 1) back()
    },
  })
}
</script>

<template>
  <view class="pw-screen cw-chat-screen">
    <AppStatusBar />
    <ChatHeader
      :title="title"
      :subtitle="subtitle"
      :online="online"
      @back="back"
      @device="openDevice"
      @more="more"
    />

    <view v-if="loading" class="cw-empty">正在读取会话…</view>
    <view v-else-if="error" class="cw-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="load">重试</view>
    </view>
    <scroll-view v-else class="cw-scroll" scroll-y :scroll-into-view="anchor">
      <view v-if="messages.length === 0" class="cw-empty">还没有消息</view>
      <template v-for="(item, index) in messages" :key="item.key">
        <view v-if="item.role === 'user'" class="cw-user-row">
          <view class="cw-user-bubble">{{ item.text }}</view>
        </view>
        <view v-else-if="item.role === 'assistant'" class="cw-assistant">
          <view v-if="startsAssistantRun(index)" class="cw-assistant-label">
            <view class="cw-assistant-mark">
              <AppIcon name="sparkle" :size="12" :stroke-width="2" tone="green" />
            </view>
            <text>{{ modelLabel }}</text>
          </view>
          <text class="cw-assistant-text">{{ item.text }}</text>
        </view>
        <view v-else class="cw-system-note">{{ item.text }}</view>
      </template>
      <view id="chat-bottom" style="height: 2rpx" />
    </scroll-view>

    <ChatComposer
      :running="running || sending"
      :offline="!online"
      :model="modelLabel"
      :permission="permissionLabel"
      @send="send"
      @stop="stop"
      @pick-model="openPicker('model')"
      @pick-permission="openPicker('permission')"
    />

    <ChatPicker
      :visible="picker !== ''"
      :title="picker === 'model' ? '选择模型' : '权限模式'"
      :options="pickerOptions"
      :current="pickerCurrent"
      @close="closePicker"
      @select="chooseOption"
    />
  </view>
</template>
