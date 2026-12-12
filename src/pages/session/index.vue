<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatApproval from '@/components/ChatApproval.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import ChatPicker, { type PickerOption } from '@/components/ChatPicker.vue'
import ChatQuestion from '@/components/ChatQuestion.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import {
  answerGatewayAttention,
  cancelGatewaySession,
  decideGatewayAttention,
  GatewayError,
  getGatewayPermissionCatalog,
  getGatewaySessionState,
  listGatewayAttentions,
  listGatewayModels,
  listGatewaySessions,
  promptGatewaySession,
  readGatewayTimeline,
  selectGatewaySessionModel,
  setGatewayMode,
  setGatewaySessionPermission,
  type GatewayAnswer,
  type GatewayAttention,
  type GatewayTimelineItem,
} from '@/api/gateway'
import { currentBinding } from '@/services/bindings'
import { checkWorkbenchConnection, describeConnectionError } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'

interface ChatItem {
  key: string
  role: 'user' | 'assistant' | 'note' | 'tool'
  text: string
  seq?: number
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
const scrollTop = ref(0)
// 用户往上翻历史时不抢滚动位置；回到底部后恢复自动跟随。
const stickToBottom = ref(true)
const showJump = ref(false)
// 首屏只展示最新 3 条；到顶继续下拉时再按 beforeSeq 往前补历史。
const hasMoreHistory = ref(false)
const loadingHistory = ref(false)
// 能否操作这台工作台：头部在线点、输入框和两个 chip 都看这一个状态。
const online = ref(true)

const picker = ref<'' | 'model' | 'permission'>('')
const modelOptions = ref<PickerOption[]>([])
const permissionOptions = ref<PickerOption[]>([])
const modelLabel = ref('默认模型')
const permissionCurrent = ref('')
const permissionDefault = ref<string | null>(null)
const currentModel = ref<{ provider: string; model: string } | null>(null)
// 手机端接管提问时，待回答的问题由桥的 attention 队列推送；一次只处理当前会话的一条。
const attention = ref<GatewayAttention | null>(null)
const answering = ref(false)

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

const showTyping = computed(() => {
  if (!running.value || sending.value) return false
  const last = messages.value[messages.value.length - 1]
  return !last || last.role !== 'assistant'
})

let loaded = false
let polling = false
let pollTimer: ReturnType<typeof setInterval> | null = null
// 提交答案后，服务端要等 Agent 真正开跑才把 running 置为 true；这段窗口内不能立刻停表。
let keepPollingUntil = 0
// 桌面端可能修改会话模型/权限；列表摘要只做低频同步，避免每次 1s 轮询都拉 142 个会话。
let summarySyncedAt = 0
let attentionPolling = false
let attentionTimer: ReturnType<typeof setInterval> | null = null
// 记录上一次滚动位置，用滚动方向判断用户是否在往上翻历史；不依赖 scrollHeight 与视口高度换算。
let lastScrollTop = 0
// 手指移动超过阈值就取消长按复制，避免滚动列表时误触「已复制」。
let copyTimer: ReturnType<typeof setTimeout> | null = null
let copyStart: { x: number; y: number; text: string } | null = null
// 首屏 onShow 与 onLoad 前后脚触发，没有 onHide 配对；只有真正离开过页面才刷新。
let hasHidden = false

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
  // 会话页在前台时由手机接管提问；离开页面立即还给桌面，避免问题被手机静默吞掉。
  void activateAttentionBridge()
  if (!hasHidden) return
  hasHidden = false
  if (loaded) {
    void refresh()
  }
  void refreshConnection()
})

onHide(() => {
  hasHidden = true
  stopPolling()
  stopAttentionPolling()
  void setGatewayMode('passthrough').catch(() => {
    // 模式切回失败不阻塞页面离开；下次进入会重新尝试接管。
  })
})

onUnload(() => {
  stopPolling()
  stopAttentionPolling()
  void setGatewayMode('passthrough').catch(() => {
    // 应用被系统回收时请求可能发不出去，下次进入会重新设置。
  })
})

function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || '本机'
}

/**
 * 这两类文本是 DSH 每轮注入给模型的上下文，不是用户真正发出去的消息；
 * 手机时间线如果原样铺出来，用户会看到一屏蓝色气泡，误以为是自己的发言。
 */
const INJECTED_CONTEXT_PREFIXES = ['项目记忆（自动注入', '用户长期记忆（dsh-memory-keeper）']

function isInjectedContext(text: string): boolean {
  const head = text.trimStart()
  return INJECTED_CONTEXT_PREFIXES.some((prefix) => head.startsWith(prefix))
}

/**
 * 连续 assistant 事件是同一轮回复被切成的多段，拼回一个气泡才像桌面端的一整段回答；
 * 工具调用单独抽成细行，不混进正文里打断阅读。
 */
function toChatItems(items: GatewayTimelineItem[]): ChatItem[] {
  const result: ChatItem[] = []
  items.forEach((item, index) => {
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (text === '') return
    const key = `${item.seq ?? index}-${item.kind}`
    if (item.kind === 'user') {
      if (isInjectedContext(text)) return
      result.push({ key, role: 'user', text, seq: item.seq })
      return
    }
    if (item.kind === 'assistant') {
      const previous = result[result.length - 1]
      if (previous?.role === 'assistant') {
        previous.text = `${previous.text}\n\n${text}`
        return
      }
      result.push({ key, role: 'assistant', text, seq: item.seq })
      return
    }
    if (item.kind === 'tool') {
      result.push({ key, role: 'tool', text, seq: item.seq })
      return
    }
    if (item.kind === 'approval') {
      result.push({ key, role: 'note', text: `等待桌面端审批：${text}`, seq: item.seq })
    }
  })
  return result
}

function applyTimeline(items: GatewayTimelineItem[], limitLatest = 0): { total: number; shown: number } {
  const next = toChatItems(items)
  const current = messages.value.filter((item) => !item.key.startsWith('local-'))
  const maxSeq = current.reduce<number | undefined>((max, item) => {
    if (item.seq === undefined) return max
    return max === undefined ? item.seq : Math.max(max, item.seq)
  }, undefined)
  const byKey = new Map(current.map((item) => [item.key, item]))
  for (const item of next) {
    // 轮询会重复返回最近一页；已有 key 允许更新流式文本，未加载过的旧 key 不能借轮询偷偷补进列表。
    if (item.seq !== undefined && maxSeq !== undefined && item.seq < maxSeq && !byKey.has(item.key)) continue
    byKey.set(item.key, item)
  }
  const merged = Array.from(byKey.values())
  const limited = limitLatest > 0 && merged.length > limitLatest ? merged.slice(-limitLatest) : merged
  // 服务端时间线偶尔比本地乐观消息晚一拍；在它回显前保留本地那条，避免发送后气泡闪一下消失。
  const pending = messages.value.filter((item) => item.key.startsWith('local-'))
  const echoed = new Set(limited.filter((item) => item.role === 'user').map((item) => item.text))
  messages.value = [...limited, ...pending.filter((item) => !echoed.has(item.text))]
  return { total: merged.length, shown: limited.length }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [state, timeline, summaries] = await Promise.all([
      getGatewaySessionState(sessionId.value),
      readGatewayTimeline(sessionId.value, { maxMessages: 30 }),
      listGatewaySessions().catch(() => null),
    ])
    const applied = applyTimeline(timeline.items, 3)
    hasMoreHistory.value = timeline.hasMore === true || applied.total > applied.shown
    cursor.value = timeline.cursor ?? state.cursor
    running.value = state.running
    if (summaries) {
      const summary = summaries.find((item) => item.id === sessionId.value)
      const binding = currentBinding()
      title.value = summary?.title || '新会话'
      subtitle.value = `${workbenchLabel(binding?.id || '', binding?.name || '', binding?.id || '')} · ${projectName(summary?.cwd || '')}`
      currentModel.value = summary?.model ?? null
      permissionCurrent.value = summary?.permission ?? ''
      refreshModelLabel()
    }
    loaded = true
    loading.value = false
    void loadCatalogs()
    await scrollToBottom(true)
    // 只有正在生成时才轮询；空闲会话打开后不再每秒请求 Gateway。
    if (running.value) startPolling()
  } catch (cause) {
    error.value = describeConnectionError(cause)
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
      const timeline = await readGatewayTimeline(sessionId.value, { maxMessages: 30 })
      applyTimeline(timeline.items)
      cursor.value = timeline.cursor ?? state.cursor
      await scrollToBottom(stickToBottom.value)
    }
    running.value = state.running
    // 桌面端可能改了模型/权限；低频同步会话摘要，让手机和桌面端保持一致。
    void syncSessionMeta()
    // 跑完最后一轮就停表，避免空闲页面一直空转请求；提交答案后的窗口期继续等 Agent 开跑。
    if (running.value) startPolling()
    else if (Date.now() >= keepPollingUntil) stopPolling()
  } catch {
    // 轮询失败保持上一帧内容，不打断阅读。
  } finally {
    polling = false
  }
}

function startPolling(): void {
  if (pollTimer) return
  // 桌面端是流式推送；Gateway 只暴露 timeline 快照，用 1s 轮询接近流式观感。
  pollTimer = setInterval(() => void refresh(), 1000)
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function refreshAttentions(): Promise<void> {
  if (attentionPolling || sessionId.value === '') return
  attentionPolling = true
  try {
    const items = await listGatewayAttentions()
    const next = items.find((item) => {
      if (item.sessionId !== sessionId.value || item.status !== 'pending') return false
      if (item.kind === 'question') return item.questions.length > 0
      return item.kind === 'approval'
    })
    attention.value = next ?? null
    void syncSessionMeta()
  } catch {
    // 旧网关没有 attention 路由或短暂断网时保持当前卡片，不打断会话。
  } finally {
    attentionPolling = false
  }
}

function startAttentionPolling(): void {
  if (attentionTimer) return
  attentionTimer = setInterval(() => void refreshAttentions(), 1200)
}

function stopAttentionPolling(): void {
  if (attentionTimer) {
    clearInterval(attentionTimer)
    attentionTimer = null
  }
}

async function activateAttentionBridge(): Promise<void> {
  try {
    await setGatewayMode('bridge')
    await refreshAttentions()
    startAttentionPolling()
  } catch {
    // 无法切换模式时聊天照常可用，只是问题会留给桌面端回答。
  }
}

async function submitQuestion(answers: GatewayAnswer[]): Promise<void> {
  const current = attention.value
  if (!current || answering.value) return
  answering.value = true
  try {
    await answerGatewayAttention(current.id, answers)
    attention.value = null
    toast('已提交')
    await refreshAttentions()
    // 回答后 Agent 会立刻开始下一轮；先启动轮询并给 running 一个宽限窗口，回复才能自动出现。
    keepPollingUntil = Date.now() + 60_000
    startPolling()
    await refresh(true)
  } catch (cause) {
    toast(cause instanceof Error ? cause.message : '提交失败，请重试')
  } finally {
    answering.value = false
  }
}

async function submitApproval(decision: 'allow' | 'reject' | 'cancel'): Promise<void> {
  const current = attention.value
  if (!current || current.kind !== 'approval' || answering.value) return
  answering.value = true
  try {
    await decideGatewayAttention(current.id, decision)
    attention.value = null
    toast(decision === 'allow' ? '已允许' : '已拒绝')
    await refreshAttentions()
    keepPollingUntil = Date.now() + 60_000
    startPolling()
    await refresh(true)
  } catch (cause) {
    toast(cause instanceof Error ? cause.message : '提交失败，请重试')
  } finally {
    answering.value = false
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
  // 目录加载完后仍找不到，说明桌面端当前的 provider 已被移除，提示用户重新选可用模型。
  modelLabel.value = found ? found.label : modelOptions.value.length > 0 ? '请选择模型' : model.model
}

async function syncSessionMeta(force = false): Promise<void> {
  if (!force && Date.now() - summarySyncedAt < 5_000) return
  summarySyncedAt = Date.now()
  try {
    const summaries = await listGatewaySessions()
    const summary = summaries.find((item) => item.id === sessionId.value)
    if (!summary) return
    title.value = summary.title || '新会话'
    const binding = currentBinding()
    subtitle.value = `${workbenchLabel(binding?.id || '', binding?.name || '', binding?.id || '')} · ${projectName(summary.cwd || '')}`
    currentModel.value = summary.model ?? null
    permissionCurrent.value = summary.permission ?? ''
    refreshModelLabel()
  } catch {
    // 摘要同步失败不影响当前会话阅读，下一轮再试。
  }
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
  // 模型目录会跟着桌面端配置变化，每次打开模型选择都重新拉一次，避免手机一直显示旧 provider。
  const stale = kind === 'model' ? modelOptions.value.length === 0 : permissionOptions.value.length === 0
  if (kind === 'model') modelOptions.value = []
  if (stale || kind === 'model') await loadCatalogs()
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
        confirmColor: '#dc2626',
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
  // 工具行和审批提示夹在同一轮回复中间，不能让它们把一次说话人标记切成两段。
  let cursor = index - 1
  while (cursor >= 0 && (messages.value[cursor]?.role === 'tool' || messages.value[cursor]?.role === 'note')) {
    cursor -= 1
  }
  return cursor < 0 || messages.value[cursor]?.role !== 'assistant'
}

async function scrollToBottom(force = false): Promise<void> {
  if (!force) return
  stickToBottom.value = true
  showJump.value = false
  lastScrollTop = 0
  await nextTick()
  anchor.value = ''
  await nextTick()
  anchor.value = 'chat-bottom'
}

function onScroll(event: Event): void {
  const detail = (event as unknown as { detail?: { scrollTop?: number } }).detail
  const top = detail?.scrollTop
  if (typeof top !== 'number') return
  // 只有用户把内容往回拉（scrollTop 明显变小）才显示「最新」；程序化滚到底会走 scrolltolower。
  if (top < lastScrollTop - 24) {
    stickToBottom.value = false
    showJump.value = true
  }
  lastScrollTop = top
}

function onScrollToLower(): void {
  stickToBottom.value = true
  showJump.value = false
}

function messageElementId(key: string): string {
  return `msg-${key}`
}

async function loadHistory(): Promise<void> {
  if (!hasMoreHistory.value || loadingHistory.value || loading.value) return
  const firstSeq = messages.value.find((item) => item.seq !== undefined)?.seq
  if (firstSeq === undefined) {
    hasMoreHistory.value = false
    return
  }
  loadingHistory.value = true
  const anchorKey = messages.value[0]?.key
  try {
    const page = await readGatewayTimeline(sessionId.value, {
      maxMessages: 30,
      beforeSeq: firstSeq,
    })
    const older = toChatItems(page.items)
    const existing = new Set(messages.value.map((item) => item.key))
    const unique = older.filter((item) => !existing.has(item.key))
    if (unique.length === 0) {
      hasMoreHistory.value = false
      return
    }
    messages.value = [...unique, ...messages.value]
    hasMoreHistory.value = page.hasMore === true
    await nextTick()
    if (anchorKey) anchor.value = messageElementId(anchorKey)
  } catch (cause) {
    toast(cause instanceof Error ? cause.message : '加载历史失败')
  } finally {
    loadingHistory.value = false
  }
}

function onScrollToUpper(): void {
  // 到顶后继续向下拉：自动补更早的一页，不需要用户点按钮。
  if (hasMoreHistory.value) void loadHistory()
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
  await scrollToBottom(true)
  try {
    await promptGatewaySession(sessionId.value, text)
    running.value = true
    // 立刻刷一次拿到服务端排队/开始事件，比等下一轮轮询更跟手。
    await new Promise((resolve) => setTimeout(resolve, 180))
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
    running.value = false
    stopPolling()
    await refresh(true)
  } catch (cause) {
    uni.showToast({ title: cause instanceof Error ? cause.message : '停止失败', icon: 'none' })
  }
}

function copyMessage(text: string): void {
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: '已复制', icon: 'none' }),
  })
}

function touchPoint(event: Event): { x: number; y: number } | null {
  const touch = (event as unknown as {
    touches?: Array<{ clientX?: number; clientY?: number; pageX?: number; pageY?: number }>
  }).touches?.[0]
  const x = typeof touch?.clientX === 'number' ? touch.clientX : touch?.pageX
  const y = typeof touch?.clientY === 'number' ? touch.clientY : touch?.pageY
  if (typeof x !== 'number' || typeof y !== 'number') return null
  return { x, y }
}

function startCopyPress(event: Event, text: string): void {
  cancelCopyPress()
  const point = touchPoint(event)
  if (!point) return
  copyStart = { ...point, text }
  copyTimer = setTimeout(() => {
    if (copyStart) copyMessage(copyStart.text)
    copyStart = null
    copyTimer = null
  }, 650)
}

function moveCopyPress(event: Event): void {
  if (!copyStart) return
  const point = touchPoint(event)
  if (!point) return
  if (Math.abs(point.x - copyStart.x) > 10 || Math.abs(point.y - copyStart.y) > 10) cancelCopyPress()
}

function cancelCopyPress(): void {
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = null
  copyStart = null
}

function back(): void {
  uni.navigateBack({
    delta: 1,
    fail: () => uni.reLaunch({ url: '/pages/shell/index' }),
  })
}

function openDevice(): void {
  uni.reLaunch({ url: '/pages/shell/index?tab=workbenches' })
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

    <view v-if="loading" class="cw-skeleton-wrap">
      <view class="cw-skeleton-bubble is-left">
        <view class="cw-skeleton-line w-80" />
        <view class="cw-skeleton-line w-60" />
        <view class="cw-skeleton-line w-40" />
      </view>
      <view class="cw-skeleton-bubble is-right">
        <view class="cw-skeleton-line w-50" />
      </view>
      <view class="cw-skeleton-bubble is-left">
        <view class="cw-skeleton-line w-70" />
        <view class="cw-skeleton-line w-55" />
      </view>
    </view>

    <view v-else-if="error" class="cw-empty">
      <view class="cw-empty-mark"><AppIcon name="alert" :size="26" tone="orange" /></view>
      <text class="cw-empty-title">会话打不开</text>
      <text class="cw-empty-text">{{ error }}</text>
      <view class="pw-btn is-ghost cw-empty-btn" role="button" @tap="load">重试</view>
    </view>

    <view v-else class="cw-chat-body">
      <scroll-view
        class="cw-scroll"
        scroll-y
        :scroll-into-view="anchor"
        :scroll-with-animation="true"
        :lower-threshold="80"
        :upper-threshold="80"
        @scroll="onScroll"
        @scrolltolower="onScrollToLower"
        @scrolltoupper="onScrollToUpper"
      >
        <view v-if="hasMoreHistory" class="cw-history-more" role="button" @tap="loadHistory">
          <text>{{ loadingHistory ? '加载中…' : '下拉加载更多历史' }}</text>
        </view>

        <view v-if="messages.length === 0 && !showTyping" class="cw-empty cw-empty-inline">
          <view class="cw-empty-mark"><AppIcon name="message" :size="26" tone="primary" /></view>
          <text class="cw-empty-title">开始对话</text>
          <text class="cw-empty-text">在下方输入问题，回复会实时出现在这里。</text>
        </view>

        <template v-for="(item, index) in messages" :key="item.key">
          <view v-if="item.role === 'user'" :id="messageElementId(item.key)" class="cw-user-row">
            <view
              class="cw-user-bubble"
              @touchstart="startCopyPress($event, item.text)"
              @touchmove="moveCopyPress"
              @touchend="cancelCopyPress"
              @touchcancel="cancelCopyPress"
            >{{ item.text }}</view>
          </view>
          <view v-else-if="item.role === 'assistant'" :id="messageElementId(item.key)" class="cw-assistant">
            <view v-if="startsAssistantRun(index)" class="cw-assistant-label">
              <view class="cw-assistant-mark">
                <AppIcon name="sparkle" :size="12" :stroke-width="2" tone="primary" />
              </view>
              <text>{{ modelLabel }}</text>
            </view>
            <view
              class="cw-assistant-bubble"
              @touchstart="startCopyPress($event, item.text)"
              @touchmove="moveCopyPress"
              @touchend="cancelCopyPress"
              @touchcancel="cancelCopyPress"
            >
              <ChatMarkdown :text="item.text" />
            </view>
          </view>
          <view v-else-if="item.role === 'tool'" :id="messageElementId(item.key)" class="cw-tool-line">
            <AppIcon name="terminal" :size="13" tone="muted" />
            <text class="cw-tool-name">{{ item.text }}</text>
          </view>
          <view v-else :id="messageElementId(item.key)" class="cw-system-note">{{ item.text }}</view>
        </template>

        <view v-if="showTyping" class="cw-assistant">
          <view v-if="startsAssistantRun(messages.length)" class="cw-assistant-label">
            <view class="cw-assistant-mark">
              <AppIcon name="sparkle" :size="12" :stroke-width="2" tone="primary" />
            </view>
            <text>{{ modelLabel }}</text>
          </view>
          <view class="cw-typing">
            <view class="cw-typing-dot" />
            <view class="cw-typing-dot" />
            <view class="cw-typing-dot" />
            <text class="cw-typing-text">正在生成</text>
          </view>
        </view>

        <view id="chat-bottom" class="cw-bottom-anchor" />
      </scroll-view>

      <view v-if="showJump" class="cw-jump-bottom" role="button" aria-label="回到最新消息" @tap="scrollToBottom(true)">
        <AppIcon name="arrow-down" :size="17" :stroke-width="2.2" tone="primary" />
      </view>
    </view>

    <view v-if="attention && !loading && !error" class="cw-question-layer">
      <view class="cw-question-mask" />
      <ChatQuestion
        v-if="attention.kind === 'question'"
        class="cw-question-card"
        :questions="attention.questions"
        :busy="answering"
        @submit="submitQuestion"
      />
      <ChatApproval
        v-else
        class="cw-question-card"
        :attention="attention"
        :busy="answering"
        @decide="submitApproval"
      />
    </view>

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

<style scoped lang="scss">
.cw-chat-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

/* 手机端问题卡按底部弹层呈现：遮住正文、浮在输入框上方，避免被聊天滚动区裁掉。 */
.cw-question-layer {
  position: absolute;
  inset: 0;
  z-index: 30;
  pointer-events: none;
}

.cw-question-mask {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.26);
  pointer-events: auto;
}

.cw-question-card {
  position: absolute;
  left: 24rpx;
  right: 24rpx;
  bottom: calc(228rpx + env(safe-area-inset-bottom));
  pointer-events: auto;
}

.cw-scroll {
  flex: 1;
  min-height: 0;
  padding: 20rpx 24rpx 8rpx;
  box-sizing: border-box;
}

.cw-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 120rpx 48rpx;
}

.cw-empty-inline {
  min-height: 60vh;
}

.cw-empty-mark {
  width: 100rpx;
  height: 100rpx;
  border-radius: 30rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.cw-empty-title {
  color: var(--ink);
  font-size: var(--text-lg);
  font-weight: 650;
}

.cw-empty-text {
  max-width: 520rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
  text-align: center;
}

.cw-empty-btn {
  width: 280rpx;
  margin-top: 16rpx;
}

.cw-history-more {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 64rpx;
  margin-bottom: 10rpx;
  color: var(--primary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.cw-history-more:active {
  opacity: 0.7;
}

.cw-bottom-anchor {
  height: 24rpx;
}

.cw-jump-bottom {
  position: absolute;
  right: 24rpx;
  bottom: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  border: 1rpx solid var(--line);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.14);
}
</style>
