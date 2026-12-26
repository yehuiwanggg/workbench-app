<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppUpdateProgress from '@/components/AppUpdateProgress.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import ChatPicker, { type PickerOption } from '@/components/ChatPicker.vue'
import GlobalAttentionLayer from '@/components/GlobalAttentionLayer.vue'
import SessionTodoCard from '@/components/SessionTodoCard.vue'
import SessionGoalCard from '@/components/SessionGoalCard.vue'
import SessionQueueList from '@/components/SessionQueueList.vue'
import SessionMoreMenu from '@/components/SessionMoreMenu.vue'
import SessionSubagentsPopover from '@/components/SessionSubagentsPopover.vue'
import SessionTimeline from '@/components/session/SessionTimeline.vue'
import { useSessionFollow } from './useSessionFollow'
import { useSessionQueue } from './useSessionQueue'
import { useSessionMenus } from './useSessionMenus'
import { toChatItems } from '@/components/chat/timeline-items'
import { eventTime, fallbackStartOf, openTurnOf } from '@/components/chat/turn-timing'
import { earliestSeqOf, fetchInitialHistory } from './initial-history'
import { mergeTimeline } from './timeline-merge'
import { isSessionMissingError } from './session-error'
import {
  buildRunPanels,
  type ChatTimelineItem,
  type RunPanelView,
} from '@/components/chat/turn-model'
import {
  createGatewaySession,
  executeGatewayCommand,
  GatewayError,
  getGatewayChanges,
  getGatewayImage,
  getGatewayPermissionCatalog,
  getGatewaySessionState,
  listGatewayModels,
  listGatewayCommands,
  listGatewaySessions,
  promptGatewaySession,
  readGatewayTimeline,
  stopGatewaySession,
  selectGatewaySessionModel,
  setGatewaySessionPermission,
  uploadGatewayAttachment,
  type GatewayModelOption,
  type GatewayCommand,
  type GatewayPromptAttachment,
  type GatewayImageRef,
  type GatewayChangesSummary,
  type GatewayTimelineItem,
} from '@/api/gateway'
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  readAttachmentBase64,
  releaseAttachment,
  type PickedAttachment,
} from '@/services/attachment-picker'
import type { GatewayFollowSnapshot } from '@/api/gateway-follow'
import type { QueueRow } from '@/components/chat/queue-types'
import { currentBinding } from '@/services/bindings'
import { markWorkbenchOnline, probeWorkbenchConnection } from '@/services/connection-status'
import { describeConnectionError, errorText } from '@/services/workbench-connection'
import { emptyBoundedCache, putBounded, type BoundedCache } from '@/utils/bounded-cache'
import { userMessageText } from '@/utils/user-message'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'
import { setAttentionFocus } from '@/stores/attentions'
import { useAppearance } from '@/services/appearance'
import { syncAppLockState } from '@/services/app-lock'
import { useSessionExecution } from './useSessionExecution'
import { projectName } from '@/utils/project-name'
import {
  accumulateUpwardScroll,
  FOLLOW_RELEASE_FALLBACK_DELTA,
  shouldReleaseFollow,
} from '@/utils/chat-scroll'

type ChatItem = ChatTimelineItem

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
const { themeClass, fontClass } = useAppearance()
const sessionId = ref('')
// 子智能体只读模式：URL 带 parent 说明这是子会话，不能输入/排队。
const subagentParent = ref('')
const subagentMode = ref<'one-shot' | 'continuable' | 'unknown'>('unknown')
const subagentTitle = ref('')
const readOnly = computed(() => subagentParent.value !== '')
const currentCwd = ref('')
const title = ref('会话')
const subtitle = ref('本机工作台')
const messages = ref<ChatItem[]>([])
// 图片按 attachmentId 缓存成 data URL，重复进会话不重复下载。
// 会话内图片 data URI 缓存：长会话/多图不能无限涨内存，超过上限按最久未使用淘汰。
const IMAGE_CACHE_LIMIT = 60
const imageCache = ref<BoundedCache<string>>(emptyBoundedCache())
const imageData = computed(() => imageCache.value.values)
const imageLoading = new Set<string>()
// 每轮文件改动摘要按事件 seq 缓存。
const changesSummary = ref<Record<number, GatewayChangesSummary>>({})
const changesLoading = new Set<number>()
const previewSrc = ref('')
// 草稿会话：还没落库，第一条消息发出时才创建。
const draftMode = ref(false)
// 草稿会话里先把模型/权限记在本地，创建会话后再写回 DSH；否则会打到不存在的会话路由。
const draftModel = ref<{ provider: string; model: string; reasoningEffort?: string } | null>(null)
const draftPermission = ref<string | null>(null)
const cursor = ref<number | null>(null)
const running = ref(false)
const loading = ref(true)
const sending = ref(false)
// 当前会话已被桌面端归档/删除：保留已看到的内容，但禁止继续发送并给出返回入口。
const sessionMissing = ref(false)
// 菜单/项目切换/子智能体弹层：纯 UI 状态，独立成 composable。
const {
  subagents,
  showSubagents,
  subagentTop,
  subagentMaxHeight,
  showMoreMenu,
  moreMenuTop,
  moreMenuRight,
  moreMenuMaxHeight,
  moreMenuItems,
  showProjectMenu,
  projectMenuTop,
  projectMenuRight,
  projectMenuMaxHeight,
  projectMenuItems,
  back,
  refreshSubagents,
  toggleSubagents,
  openSubagent,
  openProjectPicker,
  switchProject,
  more,
  selectMore,
} = useSessionMenus({
  sessionId,
  readOnly,
  draftMode,
  title,
  currentCwd,
  toast: (text) => toast(text),
  refresh: (force) => refresh(force),
})
// 实时执行态（流式正文/工具步骤/完成用时）独立成 composable；页面只负责时间线合并和布局。
const {
  liveAssistant,
  liveReasoning,
  liveStreaming,
  liveFlushing,
  execSteps,
  execStartedAt,
  completedRuns,
  execAnchorSeq,
  clearLiveMessage,
  handleAssistantStream,
  beginExecution,
  finishExecution,
  trackExecutionStep,
  liveToolSteps,
  completedDurations,
} = useSessionExecution({
  running,
  refresh: (force) => refresh(force),
  scheduleFollow: () => scheduleLiveScroll(),
  turnAnchorSeq: () => {
    // 面板的用时按「本轮第一条 assistant 的 seq」索引（turn.anchorSeq），
    // 拿最后一条会在一轮多个 assistant 时对不上，表现为只显示「已完成」没有用时。
    let index = messages.value.length - 1
    while (index >= 0 && messages.value[index].role !== 'user') index -= 1
    const anchor = messages.value.slice(index + 1).find((item) => item.role === 'assistant' && item.seq !== undefined)
    return anchor?.seq
  },
})
// 实时连接与兜底轮询：页面只提供消息处理函数，连接生命周期在 composable 里。
const { startPolling, stopPolling, startFollowing, stopFollowing } = useSessionFollow({
  sessionId,
  running,
  isLoaded: () => loaded,
  refresh: (force) => refresh(force),
  onSnapshot: handleFollowSnapshot,
  onEvent: handleFollowEvent,
  onAssistantStream: handleAssistantStream,
  addressOptions: () => addressOptions(),
  isVisible: () => !hasHidden,
  onFallback: (active) => {
    fallbackPolling = active
    if (active && liveStreaming.value) clearLiveMessage()
  },
  onStop: () => {
    fallbackPolling = false
    clearLiveMessage()
  },
})
// 待办/排队消息轮询与操作。
const {
  todos,
  goal,
  queue,
  queueBusy,
  refreshTodos,
  refreshQueue,
  refreshGoal,
  startTodoPolling,
  stopTodoPolling,
  queueItemBusy,
  editQueueItem,
  removeQueueItem,
  steerQueueItem,
} = useSessionQueue({
  sessionId,
  running,
  sending,
  toast: (text) => toast(text),
  refreshSubagents: () => refreshSubagents(),
  scrollToBottom: () => void pinToBottom(),
  onSteered: (item) => appendSteeredMessage(item),
})
// 发送失败时把正文和附件放回输入区，避免用户重打。
const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null)
// 斜杠命令候选：会话就绪后读 DSH 命令注册表；失败时输入框回退到内置的 plan/goal/compact。
const slashCommands = ref<GatewayCommand[]>([])
// 命令面板每次打开时按需刷新，配 1 分钟缓存，避免桌面端新增命令后手机一直看不到。
const SLASH_COMMANDS_TTL_MS = 60_000
let slashCommandsLoadedAt = 0
async function loadSlashCommands(force = false): Promise<void> {
  const id = sessionId.value
  if (id === '') {
    slashCommands.value = []
    return
  }
  if (!force && Date.now() - slashCommandsLoadedAt < SLASH_COMMANDS_TTL_MS) return
  slashCommandsLoadedAt = Date.now()
  try {
    const list = await listGatewayCommands(id, 6_000)
    if (sessionId.value === id) slashCommands.value = list
  } catch {
    // 老版本桥没有这个路由时保持空列表，输入框会显示内置命令。
    if (sessionId.value === id) slashCommands.value = []
  }
}
watch(sessionId, () => {
  slashCommandsLoadedAt = 0
  void loadSlashCommands(true)
})
const error = ref('')
const timelineRef = ref<InstanceType<typeof SessionTimeline> | null>(null)
// 首屏只展示最近 3 轮用户消息；到顶继续下拉时再按 beforeSeq 往前补历史。
const hasMoreHistory = ref(false)
const HISTORY_PAGE_MESSAGES = 30
const INITIAL_HISTORY_TURNS = 3
// 执行中的长轮次可能把一整页消息都占满；多翻几页来凑够首屏的最近几轮。
const INITIAL_HISTORY_MAX_PAGES = 8
// 单次下拉最多连续翻几页（跳过没有可显示内容的历史页）。
const HISTORY_LOAD_MAX_PAGES = 5
// 首次进入会话会把列表定位到最新消息，过程中 scroll-view 可能回一次"到顶"；
// 这个标记保证只有定位完成后的真实上滑才触发自动补历史。
const historyReady = ref(false)
const loadingHistory = ref(false)
// 能否操作这台工作台：头部在线点、输入框和两个 chip 都看这一个状态。
const online = ref(true)

const picker = ref<'' | 'model' | 'permission' | 'reasoning'>('')
const modelOptions = ref<PickerOption[]>([])
const modelCatalog = ref<GatewayModelOption[]>([])
const permissionOptions = ref<PickerOption[]>([])
const modelLabel = ref('默认模型')
const permissionCurrent = ref('')
const permissionDefault = ref<string | null>(null)
const currentModel = ref<{ provider: string; model: string; reasoningEffort?: string } | null>(null)
// 选完模型后暂存 provider/model，等用户在二级面板里选完推理等级再一起提交。
const pendingModel = ref<{ provider: string; model: string; label: string } | null>(null)
const reasoningOptions = ref<PickerOption[]>([])
const reasoningCurrent = ref('')
const permissionLabel = computed(() => {
  if (permissionCurrent.value === '') return '默认权限'
  // chip 必须和下拉里的名字一致，否则用户在两个地方看到两个叫法。
  const loaded = permissionOptions.value.find((item) => item.value === permissionCurrent.value)
  return loaded?.label ?? PERMISSION_LABELS[permissionCurrent.value] ?? permissionCurrent.value
})

const pickerOptions = computed(() => {
  if (picker.value === 'model') return modelOptions.value
  if (picker.value === 'reasoning') return reasoningOptions.value
  return permissionOptions.value
})
const pickerCurrent = computed(() => {
  if (picker.value === 'permission') return permissionCurrent.value
  if (picker.value === 'reasoning') return reasoningCurrent.value
  const model = currentModel.value
  return model === null ? '' : `${model.provider}\u0000${model.model}`
})
const pickerTitle = computed(() => {
  if (picker.value === 'model') return '选择模型'
  if (picker.value === 'reasoning') return '选择推理等级'
  return '权限模式'
})

const showTyping = computed(() => {
  if (!running.value || sending.value || liveAssistant.value !== '' || liveReasoning.value !== '' || liveFlushing.value) {
    return false
  }
  const last = messages.value[messages.value.length - 1]
  return !last || last.role !== 'assistant'
})

/** 最后一轮还在输出（含发送中、等待首条思考）时，执行摘要用实时数据和计时。 */
const liveRunActive = computed(
  () =>
    running.value
    || sending.value
    || showTyping.value
    || liveReasoning.value !== ''
    || liveAssistant.value !== '',
)

/**
 * 每条消息之前要不要渲染执行摘要。历史轮次用消息里的思考/工具行聚合，
 * 正在跑的轮次用实时步骤 + 实时思考，不再单独铺工具卡。
 */
const runPanels = computed(() =>
  buildRunPanels({
    items: messages.value,
    durations: completedDurations.value,
    live: {
      active: liveRunActive.value,
      running: running.value || sending.value,
      startedAt: execStartedAt.value,
      toolSteps: liveToolSteps.value,
      reasoning: liveReasoning.value,
    },
  }),
)

function runPanelOf(index: number): RunPanelView | null {
  return runPanels.value[index] ?? null
}

let loaded = false
let polling = false
// 当前时间线已载入的最早事件 seq；向上补历史时作为 beforeSeq。
let timelineOldestSeq: number | undefined
// 桌面端可能修改会话模型/权限；列表摘要只做低频同步，避免每次 1s 轮询都拉 142 个会话。
let summarySyncedAt = 0
// 首个 SSE 事件到达之前和断线期间使用轮询。
let fallbackPolling = false
// 离线后定时再探一次：网络恢复/桌面端重开时绿点能自己回来，不用用户重进页面。
let connectionProbeTimer: ReturnType<typeof setTimeout> | null = null
// 首屏 onShow 与 onLoad 前后脚触发，没有 onHide 配对；只有真正离开过页面才刷新。
let hasHidden = false
let keyboardHandler: ((result: { height: number }) => void) | null = null

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  sessionId.value = String(raw?.id ?? '')
  subagentParent.value = String(raw?.parent ?? '')
  const mode = String(raw?.mode ?? '')
  subagentMode.value = mode === 'one-shot' || mode === 'continuable' ? mode : 'unknown'
  subagentTitle.value = String(raw?.name ?? '')
  if (subagentTitle.value !== '') title.value = subagentTitle.value
  if (sessionId.value === '' && String(raw?.draft ?? '') === '1') {
    // 草稿会话：先显示空白对话页，不落库；发送第一条消息时再创建。
    draftMode.value = true
    loading.value = false
    title.value = '新会话'
    return
  }
  completedRuns.value = {}
  execAnchorSeq.value = null
  if (sessionId.value === '') {
    error.value = '缺少会话 id'
    loading.value = false
    return
  }
  if (typeof uni.onKeyboardHeightChange === 'function') {
    keyboardHandler = (result) => {
      // 软键盘弹起只是视口变矮：本来就在底部才重新贴底，正在翻历史时不能把人拽回去。
      if (result.height > 0) void autoScrollToBottom()
    }
    uni.onKeyboardHeightChange(keyboardHandler)
  }
  void load()
})

onShow(() => {
  syncAppLockState()
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  // 只看当前会话的待处理项；全局轮询和 bridge 模式归属由 App 前台生命周期统一管理。
  setAttentionFocus(sessionId.value)
  if (draftMode.value) return
  if (!hasHidden) {
    if (loaded) startFollowing()
    return
  }
  hasHidden = false
  if (loaded) {
    void refresh()
    startFollowing()
    startTodoPolling()
  }
  void refreshConnection()
})

onHide(() => {
  hasHidden = true
  setAttentionFocus('')
  stopPolling()
  stopFollowing()
  stopTodoPolling()
  stopConnectionProbe()
})

onUnload(() => {
  hasHidden = true
  setAttentionFocus('')
  // 离开会话后图片 data URI 没有复用价值，主动释放。
  imageCache.value = emptyBoundedCache()
  stopPolling()
  stopFollowing()
  stopTodoPolling()
  stopConnectionProbe()
  if (keyboardHandler) {
    if (typeof uni.offKeyboardHeightChange === 'function') {
      uni.offKeyboardHeightChange(keyboardHandler)
    }
    keyboardHandler = null
  }
})

/**
 * 历史时间线同样带 turn/start 和 turn/end。打开一个已完成的会话时，
 * 用这两条事件还原「已完成，用时」，不用依赖本轮是否刚好在页面上实时跑完。
 */
function recordCompletedRuns(items: GatewayTimelineItem[]): void {
  let turnStartedAt: number | null = null
  let anchorSeq: number | undefined
  for (const item of items) {
    if (item.type === 'turn/start') {
      turnStartedAt = eventTime(item.time)
      anchorSeq = undefined
      continue
    }
    if (item.kind === 'assistant' && turnStartedAt !== null && anchorSeq === undefined) {
      if (typeof item.seq === 'number') anchorSeq = item.seq
      continue
    }
    if (item.type === 'turn/end' && turnStartedAt !== null) {
      if (anchorSeq !== undefined && completedRuns.value[anchorSeq] === undefined) {
        completedRuns.value = {
          ...completedRuns.value,
          [anchorSeq]: {
            durationMs: Math.max(0, eventTime(item.time) - turnStartedAt),
          },
        }
      }
      turnStartedAt = null
      anchorSeq = undefined
    }
  }
}

/**
 * 计时起点必须来自本轮 turn/start 的真实时间，不能用 Date.now()：
 * 中途进入会话时用 Date.now() 会从 0 开始，离开再进来又重置；
 * 时间线被截断、找不到 turn/start 时退回本轮用户消息时间，仍比进页面时间准确。
 */
function adoptOpenTurn(items: GatewayTimelineItem[]): void {
  if (!running.value || execStartedAt.value !== null) return
  const open = openTurnOf(items)
  if (open !== null) {
    execStartedAt.value = open.startedAt
    if (execAnchorSeq.value === null && open.anchorSeq !== undefined) execAnchorSeq.value = open.anchorSeq
    return
  }
  // 时间线被截断、找不到 turn/start 时：只有最后一条就是刚发出的用户消息，
  // 才能安全地用它的时间兜底；否则宁可不显示计时，也不能借上一轮的时间算大。
  const fallback = fallbackStartOf(items)
  if (fallback !== null) execStartedAt.value = fallback
}

function applyTimeline(items: GatewayTimelineItem[], limitLatest = 0): { total: number; shown: number; hasEarlier: boolean } {
  recordCompletedRuns(items)
  const result = mergeTimeline({ items, current: messages.value, limitLatest })
  messages.value = result.items
  void hydrateImages(items)
  void hydrateChanges(items)
  return { total: result.total, shown: result.shown, hasEarlier: result.hasEarlier }
}

/** 拉取时间线里还没缓存的图片；失败不影响文字阅读。 */
async function hydrateImages(items: GatewayTimelineItem[]): Promise<void> {
  const refs = items.flatMap((item) => item.imageRefs ?? [])
  for (const ref of refs) {
    const id = ref.attachmentId
    if (imageData.value[id] || imageLoading.has(id)) continue
    imageLoading.add(id)
    try {
      const result = await getGatewayImage(sessionId.value, id)
      if (result.data) {
        imageCache.value = putBounded(
          imageCache.value,
          id,
          `data:${result.mediaType || ref.mediaType};base64,${result.data}`,
          IMAGE_CACHE_LIMIT,
        )
      }
    } catch {
      // 单张图片失败不影响消息正文。
    } finally {
      imageLoading.delete(id)
    }
  }
}

function previewImage(ref: GatewayImageRef): void {
  const src = imageData.value[ref.attachmentId]
  if (!src) return
  // 系统看图器支持双指缩放、保存到相册；不可用时退回页内大图。
  if (typeof uni.previewImage === 'function') {
    uni.previewImage({ urls: [src], current: src, indicator: 'none' })
    return
  }
  previewSrc.value = src
}

/** 消息长按：复制、引用回复、重新发送（仅用户消息）。 */
function handleMessageAction(role: 'user' | 'assistant', item: ChatItem): void {
  const text = role === 'user' ? userMessageText(item.text) : item.text
  const actions: Array<{ label: string; run: () => void }> = []
  if (text.trim() !== '') {
    actions.push({ label: '复制文字', run: () => copyText(text) })
    actions.push({ label: '引用回复', run: () => quoteText(text) })
  }
  if (role === 'user' && text.trim() !== '') {
    actions.push({ label: '重新发送', run: () => confirmResend(text) })
  }
  if (actions.length === 0) return
  uni.showActionSheet({
    itemList: actions.map((action) => action.label),
    success: (result) => {
      actions[result.tapIndex]?.run()
    },
  })
}

function copyText(text: string): void {
  uni.setClipboardData({
    data: text,
    success: () => toast('已复制'),
  })
}

function quoteText(text: string): void {
  if (readOnly.value || sessionMissing.value) return
  composerRef.value?.insertQuote(text)
  toast('已引用到输入框')
}

function confirmResend(text: string): void {
  if (readOnly.value || sessionMissing.value) return
  uni.showModal({
    title: '重新发送',
    content: '把这条消息再发送一次？',
    confirmText: '发送',
    success: (result) => {
      if (result.confirm) void send(text)
    },
  })
}

/** 验收退回：把修改意见作为一条消息发回当前会话，让桌面端继续改。 */
function handleReviewReject(feedback: string): void {
  if (readOnly.value || sessionMissing.value) return
  const text = feedback.trim()
  if (text === '') return
  void send(`退回修改：\n${text}`)
}

/** 拉取时间线里出现的每轮改动摘要。 */
async function hydrateChanges(items: GatewayTimelineItem[]): Promise<void> {
  const seqs: number[] = []
  for (const item of items) {
    if (item.kind !== 'changes' || typeof item.seq !== 'number') continue
    const seq = item.seq
    if (changesSummary.value[seq] || changesLoading.has(seq)) continue
    changesLoading.add(seq)
    seqs.push(seq)
  }
  // 一次最多并发 3 个，长会话里多轮改动摘要不用排长队串行等。
  let index = 0
  const worker = async (): Promise<void> => {
    while (index < seqs.length) {
      const seq = seqs[index]
      index += 1
      if (seq === undefined) continue
      try {
        const summary = await getGatewayChanges(sessionId.value, seq)
        changesSummary.value = { ...changesSummary.value, [seq]: summary }
      } catch {
        // 单轮改动拉不到不影响聊天。
      } finally {
        changesLoading.delete(seq)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, seqs.length) }, () => worker()))
}

/** 某条消息前的执行摘要对应的文件改动；没有改动时返回 null。 */
function changesForRun(index: number): GatewayChangesSummary | null {
  // 改动清单挂在轮次开头的执行面板上，但展示在回复末尾（时间戳上面）；
  // 从当前消息往前找本轮面板，找到用户消息就说明这条不属于任何一轮内容。
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    const panel = runPanelOf(cursor)
    if (panel !== null) {
      if (panel.changesSeq === undefined) return null
      return changesSummary.value[panel.changesSeq] ?? null
    }
    if (messages.value[cursor]?.role === 'user') return null
  }
  return null
}

/** 子智能体会话的 durable 地址参数；普通会话返回空对象。 */
function addressOptions(): { parentSessionId?: string; mode?: 'one-shot' | 'continuable' | 'unknown' } {
  return subagentParent.value === '' ? {} : { parentSessionId: subagentParent.value, mode: subagentMode.value }
}

/**
 * 进入会话时读取时间线。DSH 按消息条数截断，执行中的长轮次（大量助手步骤/工具事件）
 * 可能占满最新一页，使页内没有任何用户消息；只取一页会让首屏只剩执行面板和「加载历史」。
 * 这里往前翻到至少包含最近几轮，再交给 applyTimeline 截断展示。
 */
async function readInitialTimeline(): Promise<{
  items: GatewayTimelineItem[]
  cursor: number | null
  hasMore: boolean
}> {
  let cursor: number | null = null
  const history = await fetchInitialHistory({
    minTurns: INITIAL_HISTORY_TURNS,
    maxPages: INITIAL_HISTORY_MAX_PAGES,
    fetchPage: async (beforeSeq) => {
      const page = await readGatewayTimeline(sessionId.value, {
        maxMessages: HISTORY_PAGE_MESSAGES,
        ...(beforeSeq === undefined ? {} : { beforeSeq }),
        ...addressOptions(),
      })
      if (beforeSeq === undefined) cursor = page.cursor ?? null
      return page
    },
  })
  return { items: history.items, cursor, hasMore: history.hasMore }
}

/** 当前消息里最早一条带 seq 的消息位置。 */
function oldestMessageSeq(): number | undefined {
  let oldest: number | undefined
  for (const item of messages.value) {
    if (typeof item.seq !== 'number' || !Number.isFinite(item.seq)) continue
    if (oldest === undefined || item.seq < oldest) oldest = item.seq
  }
  return oldest
}

async function load(): Promise<void> {
  if (draftMode.value) return
  loading.value = true
  historyReady.value = false
  timelineOldestSeq = undefined
  error.value = ''
  sessionMissing.value = false
  try {
    const [state, timeline, summaries] = await Promise.all([
      readOnly.value ? Promise.resolve(null) : getGatewaySessionState(sessionId.value),
      readInitialTimeline(),
      readOnly.value ? Promise.resolve(null) : listGatewaySessions().catch(() => null),
    ])
    const applied = applyTimeline(timeline.items, INITIAL_HISTORY_TURNS)
    hasMoreHistory.value = timeline.hasMore === true || applied.hasEarlier
    // 被首屏轮次截断时，从截断后的第一条消息往前补；否则按已载入的最早原始事件补。
    timelineOldestSeq = applied.hasEarlier
      ? oldestMessageSeq()
      : earliestSeqOf(timeline.items) ?? oldestMessageSeq()
    cursor.value = timeline.cursor ?? state?.cursor ?? null
    running.value = state?.running === true
    // 中途进入正在执行的会话时，用时间线里真实的本轮开始时间，而不是进页面时间。
    adoptOpenTurn(timeline.items)
    if (summaries) {
      const summary = summaries.find((item) => item.id === sessionId.value)
      const binding = currentBinding()
      title.value = summary?.title || '新会话'
      currentCwd.value = (summary?.cwd ?? '').trim()
      subtitle.value = `${workbenchLabel(binding?.id || '', binding?.name || '', binding?.id || '')} · ${projectName(summary?.cwd || '')}`
      currentModel.value = summary?.model ?? null
      permissionCurrent.value = summary?.permission ?? ''
      refreshModelLabel()
    } else if (readOnly.value && subagentTitle.value !== '') {
      title.value = subagentTitle.value
      subtitle.value = '子智能体 · 只读'
    }
    loaded = true
    loading.value = false
    void loadCatalogs()
    // 首次进入会话默认停在最新消息处，属于用户主动姿态，直接重新贴底。
    await pinToBottom()
    // 定位完成前 scroll-view 会先停在顶部，等一帧再允许自动补历史。
    setTimeout(() => {
      if (!loading.value) historyReady.value = true
    }, 150)
    // 进入会话只显示最近几轮（readInitialTimeline 已保证长轮次下也能拿到最近几轮），
    // 更早的历史由用户下滑触发（scrolltoupper）。
    // 只有正在生成时才轮询；空闲会话打开后不再每秒请求 Gateway。
    if (running.value) startPolling()
    startFollowing()
    if (!readOnly.value) {
      void refreshSubagents()
      startTodoPolling()
    }
  } catch (cause) {
    loading.value = false
    if (isSessionMissingError(cause)) {
      markSessionMissing()
      return
    }
    error.value = describeConnectionError(cause)
    markRefreshFailure()
  }
}

/**
 * 拉一次最新状态。返回 true 表示这次刷新让时间线/运行态发生了变化，
 * 页面级看门狗据此判断流是否半开（拿到新数据但 SSE 一直不推事件）。
 */
async function refresh(force = false): Promise<boolean> {
  if (sessionMissing.value || !loaded || polling) return false
  polling = true
  try {
    // 子智能体会话只读：state/prompt 不适用，只补时间线增量。
    if (readOnly.value) {
      const before = cursor.value
      const timeline = await readGatewayTimeline(sessionId.value, { maxMessages: 30, timeoutMs: 12_000, ...addressOptions() })
      applyTimeline(timeline.items)
      cursor.value = timeline.cursor ?? cursor.value
      markRefreshSuccess()
      await autoScrollToBottom()
      return cursor.value !== before
    }
    // 中继离线时请求会挂在服务端排队（最长 25–30 秒）；轮询用短超时快速失败，
    // 不让一条状态请求长时间占住 App 到服务器的连接。
    const previousRunning = running.value
    const previousCursor = cursor.value
    const state = await getGatewaySessionState(sessionId.value, 8_000)
    const changed = force || state.cursor !== cursor.value
    let latestItems: GatewayTimelineItem[] | null = null
    if (changed) {
      const timeline = await readGatewayTimeline(sessionId.value, { maxMessages: 30, timeoutMs: 12_000, ...addressOptions() })
      latestItems = timeline.items
      applyTimeline(timeline.items)
      cursor.value = timeline.cursor ?? state.cursor
      await autoScrollToBottom()
    }
    running.value = state.running
    // 状态已结束但 turn/end 可能没推过来（断线/漏帧）：按状态收表，避免计时一直涨；
    // 完成用时交给时间线里的 turn/start + turn/end 还原，这里不覆盖。
    if (!state.running && execStartedAt.value !== null) {
      execStartedAt.value = null
      execAnchorSeq.value = null
      execSteps.value = []
    }
    if (latestItems !== null) adoptOpenTurn(latestItems)
    // 状态读得到就说明网关和桥都在，绿点立刻恢复，不用等下一次健康检查。
    markRefreshSuccess()
    // 桌面端可能改了模型/权限；低频同步会话摘要，让手机和桌面端保持一致。
    void syncSessionMeta()
    // 正常流只在运行中低频校准状态，断线时恢复快速轮询。
    if (fallbackPolling) startPolling(running.value ? 1_000 : 2_000)
    else if (running.value) startPolling(5_000)
    else stopPolling()
    return latestItems !== null || state.running !== previousRunning || cursor.value !== previousCursor
  } catch (cause) {
    // 轮询失败保持上一帧内容，不打断阅读；连续失败才把绿点置灰并启动重探。
    if (isSessionMissingError(cause)) {
      markSessionMissing()
      return false
    }
    markRefreshFailure()
    return false
  } finally {
    polling = false
  }
}

// 轮询/主动刷新连续失败次数：单次网络抖动不把绿点打成灰，连续两次才判离线。
let refreshFailures = 0

function markRefreshSuccess(): void {
  refreshFailures = 0
  if (!online.value) online.value = true
  stopConnectionProbe()
  markWorkbenchOnline()
}

function markRefreshFailure(): void {
  refreshFailures += 1
  if (refreshFailures < 2 && online.value) return
  online.value = false
  scheduleConnectionProbe()
}

/** 会话被桌面端归档或删除：停掉所有轮询，保留已读内容，禁止继续操作。 */
function markSessionMissing(): void {
  if (sessionMissing.value) return
  sessionMissing.value = true
  stopPolling()
  stopFollowing()
  stopTodoPolling()
  clearLiveMessage()
}

/** 离线后过几秒再探一次：网络恢复或桌面端重开时绿点能自己回来。 */
function scheduleConnectionProbe(delay = 5_000): void {
  if (connectionProbeTimer !== null) return
  connectionProbeTimer = setTimeout(() => {
    connectionProbeTimer = null
    if (online.value) return
    void refreshConnection()
  }, delay)
}

function stopConnectionProbe(): void {
  if (connectionProbeTimer !== null) {
    clearTimeout(connectionProbeTimer)
    connectionProbeTimer = null
  }
}

/** 滚动跟随由时间线组件判断是否贴底，页面只负责触发排程。 */
function scheduleLiveScroll(): void {
  timelineRef.value?.scheduleFollow()
}

function handleFollowSnapshot(snapshot: GatewayFollowSnapshot): void {
  applyTimeline(snapshot.items)
  // snapshot 固定只带最新一页，不能用 snapshot.hasMore 覆盖首屏算好的「还有更早历史」；
  // 首次加载若因全是不可见条目而没有消息，补上最早 seq 供之后下拉使用。
  if (timelineOldestSeq === undefined) {
    timelineOldestSeq = earliestSeqOf(snapshot.items)
  }
  const current = cursor.value ?? 0
  cursor.value = Math.max(current, snapshot.cursor)
  if (snapshot.items.length > 0) loading.value = false
  // 打开一个正在执行的会话时，当前轮已经开始，snapshot 里已经带着工具调用；
  // 把它们补进执行卡，否则要等到下一次工具事件才会显示卡片。
  if (running.value) {
    const lastUserSeq = snapshot.items.reduce((max, item) => {
      return item.kind === 'user' ? Math.max(max, item.seq ?? 0) : max
    }, 0)
    snapshot.items
      .filter((item) => item.kind === 'tool' && (item.seq ?? 0) > lastUserSeq)
      .forEach((item) => trackExecutionStep(item))
    adoptOpenTurn(snapshot.items)
  }
  scheduleLiveScroll()
}

function handleFollowEvent(item: GatewayTimelineItem): void {
  applyTimeline([item])
  if (typeof item.seq === 'number') cursor.value = Math.max(cursor.value ?? 0, item.seq)
  if (item.type === 'turn/start') beginExecution(item.time)
  if (item.type === 'turn/end') finishExecution(item.time)
  if (item.kind === 'tool') trackExecutionStep(item)
  if (item.kind === 'assistant') {
    if (execStartedAt.value !== null && execAnchorSeq.value === null && typeof item.seq === 'number') {
      execAnchorSeq.value = item.seq
    }
    // 时间线回显的已经是完整正文，立即撤掉临时气泡，避免同一段话/思考短暂出现两遍。
    if ((liveAssistant.value !== '' || liveReasoning.value !== '') && !liveStreaming.value) clearLiveMessage()
  }
  if (item.kind === 'user' || item.kind === 'assistant') running.value = true
  scheduleLiveScroll()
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
  const found = modelCatalog.value.find(
    (item) => item.provider === model.provider && item.model === model.model,
  )
  const effort = model.reasoningEffort
    ? found?.reasoning?.efforts.find((item) => item.id === model.reasoningEffort)
    : undefined
  // 目录加载完后仍找不到，说明桌面端当前的 provider 已被移除，提示用户重新选可用模型。
  modelLabel.value = found
    ? `${found.name}${effort ? ` · ${effort.name}` : ''}`
    : modelOptions.value.length > 0
      ? '请选择模型'
      : model.model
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
    currentCwd.value = (summary.cwd ?? '').trim()
    subtitle.value = `${workbenchLabel(binding?.id || '', binding?.name || '', binding?.id || '')} · ${projectName(summary.cwd || '')}`
    currentModel.value = summary.model ?? null
    permissionCurrent.value = summary.permission ?? ''
    refreshModelLabel()
  } catch {
    // 摘要同步失败不影响当前会话阅读，下一轮再试。
  }
}

async function refreshConnection(): Promise<void> {
  const connection = await probeWorkbenchConnection()
  online.value = connection.online
  if (connection.online) refreshFailures = 0
  else scheduleConnectionProbe()
}

/**
 * 目录一次取回缓存住：模型目录会走一次上游探测，权限目录跟着插件挂载变化，
 * 都不适合在每次开下拉时现拉。
 */
async function loadCatalogs(): Promise<void> {
  const tasks: Array<Promise<unknown>> = []
  if (modelOptions.value.length === 0) {
    tasks.push(listGatewayModels().then((models) => {
      modelCatalog.value = models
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
  if (kind === 'model') {
    modelOptions.value = []
    modelCatalog.value = []
  }
  if (stale || kind === 'model') await loadCatalogs()
}

function closePicker(): void {
  picker.value = ''
  if (pendingModel.value !== null) {
    pendingModel.value = null
    reasoningOptions.value = []
    reasoningCurrent.value = ''
  }
}

async function chooseOption(value: string): Promise<void> {
  if (picker.value === 'model') {
    await chooseModel(value)
    return
  }
  if (picker.value === 'reasoning') {
    await applyReasoning(value)
    return
  }
  if (picker.value === 'permission') {
    await applyPermission(value)
  }
}

/** 模型选完先看目录里有没有推理等级；有就进第二级，没有就直接提交。 */
async function chooseModel(value: string): Promise<void> {
  const [provider, model] = value.split('\u0000')
  if (!provider || !model) return
  const option = modelCatalog.value.find((item) => item.provider === provider && item.model === model)
  const efforts = option?.reasoning?.efforts ?? []
  picker.value = ''
  if (efforts.length > 1) {
    pendingModel.value = { provider, model, label: option?.name ?? model }
    reasoningOptions.value = efforts.map((effort) => ({
      value: effort.id,
      label: effort.name,
      ...(effort.description ? { description: effort.description } : {}),
    }))
    reasoningCurrent.value =
      currentModel.value?.provider === provider && currentModel.value.model === model
        ? currentModel.value.reasoningEffort ?? option?.reasoning?.defaultEffort ?? ''
        : option?.reasoning?.defaultEffort ?? ''
    picker.value = 'reasoning'
    return
  }
  const effort = efforts.length === 1 ? efforts[0]?.id : option?.reasoning?.defaultEffort
  await applyModelSelection(provider, model, effort)
}

async function applyReasoning(value: string): Promise<void> {
  const target = pendingModel.value
  if (target === null) return
  picker.value = ''
  await applyModelSelection(target.provider, target.model, value)
}

async function applyModelSelection(provider: string, model: string, reasoningEffort?: string): Promise<void> {
  pendingModel.value = null
  reasoningOptions.value = []
  reasoningCurrent.value = ''
  // 草稿会话还没落库：只记本地，等创建会话后再写回，避免 /sessions//model 404。
  if (draftMode.value) {
    draftModel.value = { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
    currentModel.value = { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
    refreshModelLabel()
    return
  }
  try {
    const result = await selectGatewaySessionModel(sessionId.value, {
      provider,
      model,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    })
    currentModel.value = {
      provider: result.selected.provider,
      model: result.selected.model,
      ...(result.selected.reasoningEffort ? { reasoningEffort: result.selected.reasoningEffort } : {}),
    }
    refreshModelLabel()
  } catch (cause) {
    toast(errorText(cause, '切换模型失败'))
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
  // 草稿会话只记本地，创建后再写回。
  if (draftMode.value) {
    draftPermission.value = value
    permissionCurrent.value = value
    return
  }
  try {
    const result = await setGatewaySessionPermission(sessionId.value, value)
    permissionCurrent.value = result.current
  } catch (cause) {
    toast(errorText(cause, '切换权限失败'))
  }
}

/** 用户明确要回到底部（发送、点「最新」、首次加载）。 */
async function pinToBottom(animate = false): Promise<void> {
  await timelineRef.value?.scrollToBottom(animate)
}

/** 流式输出/轮询触发的自动贴底；是否真的滚动由时间线组件判断。 */
async function autoScrollToBottom(): Promise<void> {
  await timelineRef.value?.autoScrollToBottom()
}

/** 排队消息的文本部分（inbox 内容块里只取 text）。 */
function queueTextOf(item: QueueRow): string {
  return item.content
    .map((block) =>
      block !== null && typeof block === 'object' && (block as { type?: string }).type === 'text'
        ? String((block as { text?: string }).text ?? '')
        : '',
    )
    .filter((text) => text !== '')
    .join('\n')
    .trim()
}

/**
 * 插队成功后立刻把这条消息补进时间线。
 * DSH 的 steer 只是把消息注进当前轮，回显可能等到下一步；不补一条本地气泡，
 * 用户只能看到 toast，会以为「点了没发出去」。刷新到服务端回显后自动去重。
 */
function appendSteeredMessage(item: QueueRow): void {
  const text = queueTextOf(item)
  if (text === '') return
  const key = `local-steer-${item.id}`
  if (messages.value.some((message) => message.key === key)) return
  messages.value = [...messages.value, { key, role: 'user', text }]
  void pinToBottom(true)
  void refresh(true)
}

async function loadHistory(): Promise<void> {
  if (!hasMoreHistory.value || loadingHistory.value || loading.value) return
  loadingHistory.value = true
  // 锚点要落在真正有 DOM 的 user/assistant 上，由时间线组件量取并补偿位置。
  const historyAnchor = (await timelineRef.value?.captureHistoryAnchor()) ?? null
  let inserted = false
  let pages = 0
  try {
    while (pages < HISTORY_LOAD_MAX_PAGES) {
      const beforeSeq = timelineOldestSeq
      if (beforeSeq === undefined) {
        hasMoreHistory.value = false
        break
      }
      const page = await readGatewayTimeline(sessionId.value, {
        maxMessages: HISTORY_PAGE_MESSAGES,
        beforeSeq,
        ...addressOptions(),
      })
      pages += 1
      const older = toChatItems(page.items)
      const existing = new Set(messages.value.map((item) => item.key))
      const unique = older.filter((item) => !existing.has(item.key))
      const pageOldest = earliestSeqOf(page.items)
      if (unique.length > 0) {
        messages.value = [...unique, ...messages.value]
        inserted = true
      }
      // 这一页可能只有工具/注入上下文等不可显示条目；仍要继续往前翻，不能直接当没有历史。
      if (pageOldest !== undefined && pageOldest < beforeSeq) timelineOldestSeq = pageOldest
      hasMoreHistory.value = page.hasMore === true
      if (inserted || !hasMoreHistory.value) break
      if (pageOldest === undefined || pageOldest >= beforeSeq) {
        hasMoreHistory.value = false
        break
      }
    }
    if (inserted) await timelineRef.value?.applyHistoryInsert(historyAnchor)
  } catch (cause) {
    toast(errorText(cause, '加载历史失败'))
  } finally {
    loadingHistory.value = false
  }
}

/** 把本地选中的图片登记成可渲染的缩略图：App 用本地文件路径，H5 用 object URL。 */
function registerLocalImages(files: PickedAttachment[]): GatewayImageRef[] {
  const refs: GatewayImageRef[] = []
  files.forEach((file, index) => {
    const key = `local-img-${Date.now()}-${index}`
    let src = ''
    try {
      src =
        file.file && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file.file)
          : file.path
    } catch {
      src = file.path
    }
    if (src === '') return
    imageCache.value = putBounded(imageCache.value, key, src, IMAGE_CACHE_LIMIT)
    refs.push({ attachmentId: key, mediaType: file.mediaType ?? 'image/jpeg', name: file.name })
  })
  return refs
}

async function send(text: string, attachments: PickedAttachment[] = []): Promise<void> {
  if (sending.value) return
  if (sessionMissing.value) {
    toast('会话已在桌面端归档或删除，不能再发送')
    return
  }
  // 离线时先把话拦住，不然要等十几秒超时才知道发不出去。
  if (!online.value) {
    toast('工作台离线，暂时不能发送')
    return
  }
  // 斜杠命令（/plan、/goal ...）交给 DSH 自己解析，不发给模型。
  // 带附件时按普通消息处理，避免命令和附件混在一起。
  const commandLine = text.trim()
  if (commandLine.startsWith('/') && attachments.length === 0) {
    if (draftMode.value) {
      toast('先发一条消息创建会话，再用 / 命令')
      return
    }
    sending.value = true
    try {
      const result = await executeGatewayCommand(sessionId.value, commandLine)
      if (!result.accepted) throw new Error('命令没有被接受')
      void refreshGoal()
      void refreshTodos()
      // 命令可能改变目标/计划并写入时间线，刷新一次让结果立刻可见。
      void refresh(true)
    } catch (cause) {
      // 命令没执行成功就把原文还回输入区，省得用户重打。
      composerRef.value?.restoreInput(commandLine, [])
      if (isSessionMissingError(cause)) markSessionMissing()
      toast(errorText(cause, '命令执行失败'))
    } finally {
      sending.value = false
    }
    return
  }
  // 当前轮还在跑时，这条消息会进 DSH 队列；先记下来，受理后立刻给排队反馈。
  const queueing = running.value
  sending.value = true
  const files = attachments.slice(0, MAX_ATTACHMENTS)
  const target = currentBinding()
  const checkDestination = () => {
    const active = currentBinding()
    if (files.length && (!target || active?.id !== target.id || active.deviceToken !== target.deviceToken)) {
      throw new Error('工作台连接已切换，已停止发送附件')
    }
  }
  // 图片不走文件名文本：本地先按缩略图占位（发送期间盖加载层），
  // 文档仍保留文件名，服务端回显后 displayUserText 会去掉图片名。
  const images = files.filter((file) => file.kind === 'image')
  const documents = files.filter((file) => file.kind !== 'image')
  const displayText = [text, ...documents.map((file) => `[文件] ${file.name}`)]
    .filter((line) => line !== '')
    .join('\n')
  // 排队消息不会立刻进时间线（要等轮到它执行才有 user 事件），
  // 先画一条本地气泡会在手机上留下一条永远不被服务端确认的“假对话”。
  // 运行中只刷排队区，让排队列表给出受理反馈。
  const optimistic: ChatItem | null = queueing
    ? null
    : {
        key: `local-${Date.now()}`,
        role: 'user',
        text: displayText,
        ...(images.length > 0 ? { imageRefs: registerLocalImages(images), pending: true } : {}),
      }
  if (optimistic !== null) messages.value = [...messages.value, optimistic]
  // 草稿会话本次发送里是否新建了会话：失败时用来区分「会话已建但消息没发出」。
  let createdInSend = false
  try {
    await pinToBottom(true)
    checkDestination()
    // 先把附件大小校验和读取做完，再创建草稿会话：
    // 附件读取失败时不会在列表里留下一条没有任何消息的空会话。
    const prepared: Array<{ file: PickedAttachment; data: string }> = []
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        throw new Error(`「${file.name}」超过 20 MB 上限`)
      }
      let data = ''
      try {
        data = await readAttachmentBase64(file)
      } catch (cause) {
        // 把失败钉到具体文件上：手机端排障时能分清是选图、读文件还是上传。
        throw new Error(`读取「${file.name}」失败：${errorText(cause, '无法访问文件')}`)
      }
      checkDestination()
      prepared.push({ file, data })
    }
    if (draftMode.value) {
      // 草稿会话的第一条消息：先创建会话，再把消息发进去。
      const created = await createGatewaySession()
      const id = created.session?.id || created.sessionId || created.id || ''
      if (id === '') throw new Error('工作台没有返回会话 id')
      createdInSend = true
      sessionId.value = id
      draftMode.value = false
      // 把草稿里预选的模型/权限写回新会话；失败不阻塞第一条消息。
      if (draftModel.value) {
        const selection = draftModel.value
        draftModel.value = null
        try {
          await selectGatewaySessionModel(id, selection)
        } catch {
          // 新会话没写回成功时保持默认模型。
        }
      }
      if (draftPermission.value) {
        const preset = draftPermission.value
        draftPermission.value = null
        try {
          await setGatewaySessionPermission(id, preset)
        } catch {
          // 权限写回失败时保持默认权限。
        }
      }
      // 会话刚创建：接上实时流和底部任务/排队轮询，行为与正常打开会话一致。
      loaded = true
      startFollowing()
      startTodoPolling()
    }
    const receipts: GatewayPromptAttachment[] = []
    for (const { file, data } of prepared) {
      checkDestination()
      const uploaded = await uploadGatewayAttachment(sessionId.value, file.name, data, file.mediaType)
      receipts.push({ name: file.name, receiptId: uploaded.receiptId })
    }
    checkDestination()
    await promptGatewaySession(sessionId.value, text, receipts)
    // 附件已经上传、消息也被受理：本地占位不再需要加载层，
    // 等服务端回显替换成带真实 attachmentId 的正式消息。
    if (optimistic !== null) {
      messages.value = messages.value.map((item) =>
        item.key === optimistic.key ? { ...item, pending: false } : item,
      )
    }
    files.forEach(releaseAttachment)
    running.value = true
    // 运行中再发会进队列：受理后立刻提示并连拉两次 queue（第二次兜住 DSH 入队稍晚的情况），
    // 排队行不用等下一个 2.5 秒轮询。
    if (queueing) {
      toast('已加入排队')
      void refreshQueue()
      setTimeout(() => void refreshQueue(), 400)
    } else {
      void refreshQueue()
    }
    // 立刻刷一次拿到服务端排队/开始事件，比等下一轮轮询更跟手。
    await new Promise((resolve) => setTimeout(resolve, 180))
    await refresh(true)
  } catch (cause) {
    if (optimistic !== null) {
      messages.value = messages.value.filter((item) => item.key !== optimistic.key)
    }
    // 失败时把内容还回输入区：草稿在发送时已经清掉，不恢复就真丢了。
    composerRef.value?.restoreInput(text, files)
    if (isSessionMissingError(cause)) {
      markSessionMissing()
      toast('会话已在桌面端归档或删除，不能再发送')
      return
    }
    // 网关连不上时同步把输入区置灰，用户不用反复点发送试；随后自动重探。
    if (cause instanceof GatewayError && cause.statusCode === 0) {
      online.value = false
      scheduleConnectionProbe()
    }
    uni.showToast({
      title: createdInSend
        ? `会话已创建，但发送失败：${errorText(cause, '请重试')}`
        : errorText(cause, '发送失败'),
      icon: 'none',
    })
  } finally {
    sending.value = false
  }
}

async function stop(): Promise<void> {
  try {
    await stopGatewaySession(sessionId.value)
    running.value = false
    stopPolling()
    await refresh(true)
  } catch (cause) {
    if (isSessionMissingError(cause)) markSessionMissing()
    uni.showToast({ title: errorText(cause, '停止失败'), icon: 'none' })
  }
}

</script>

<template>
  <view class="pw-screen cw-chat-screen" :class="[themeClass, fontClass]">
    <AppStatusBar />
    <ChatHeader
      :title="title"
      :subtitle="subtitle"
      :online="online"
      :subagent-total="subagents.length"
      :subagent-running="subagents.filter((item) => item.status === 'running').length"
      @back="back"
      @project="openProjectPicker"
      @more="more"
      @subagents="toggleSubagents"
    />
    <view v-if="!online && !sessionMissing && !loading && !error" class="cw-conn-banner" role="status">
      <text>连接已断开，正在重试…</text>
    </view>
    <SessionSubagentsPopover
      v-if="showSubagents"
      :items="subagents"
      :top="subagentTop"
      :max-height="subagentMaxHeight"
      @close="showSubagents = false"
      @select="openSubagent"
    />
    <SessionMoreMenu
      v-if="showMoreMenu"
      :items="moreMenuItems"
      :top="moreMenuTop"
      :right="moreMenuRight"
      :max-height="moreMenuMaxHeight"
      @close="showMoreMenu = false"
      @select="selectMore"
    />
    <SessionMoreMenu
      v-if="showProjectMenu"
      :items="projectMenuItems"
      :active-key="currentCwd"
      :top="projectMenuTop"
      :right="projectMenuRight"
      :max-height="projectMenuMaxHeight"
      @close="showProjectMenu = false"
      @select="switchProject"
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

    <SessionTimeline
      v-else
      ref="timelineRef"
      :messages="messages"
      :image-data="imageData"
      :run-panel-at="runPanelOf"
      :changes-at="changesForRun"
      :live-assistant="liveAssistant"
      :live-streaming="liveStreaming"
      :generating="running || sending"
      :show-typing="showTyping"
      :has-more-history="hasMoreHistory"
      :loading-history="loadingHistory"
      :ready="historyReady"
      :session-id="sessionId"
      :reviewable="!readOnly && !sessionMissing"
      @load-history="loadHistory"
      @preview-image="previewImage"
      @message-action="handleMessageAction"
      @review-reject="handleReviewReject"
    />

    <SessionGoalCard v-if="goal && !readOnly && !sessionMissing" :goal="goal" />
    <SessionTodoCard v-if="todos.length > 0 && !readOnly && !sessionMissing" :todos="todos" />
    <SessionQueueList
      v-if="queue.length > 0 && !readOnly && !sessionMissing"
      :items="queue"
      :running="running || sending"
      :busy-ids="queueBusy"
      @edit="editQueueItem"
      @remove="removeQueueItem"
      @steer="steerQueueItem"
    />

    <ChatComposer
      v-if="!readOnly && !sessionMissing"
      ref="composerRef"
      :running="running"
      :sending="sending"
      :offline="!online"
      :session-id="sessionId"
      :commands="slashCommands"
      :model="modelLabel"
      :permission="permissionLabel"
      @send="send"
      @stop="stop"
      @pick-model="openPicker('model')"
      @pick-permission="openPicker('permission')"
      @commands-open="loadSlashCommands()"
    />

    <view v-if="sessionMissing && !readOnly" class="cw-missing-bar">
      <text class="cw-missing-text">会话已在桌面端归档或删除，不能再继续对话</text>
      <view class="pw-btn is-ghost cw-missing-btn" role="button" @tap="back">返回列表</view>
    </view>

    <ChatPicker
      :visible="picker !== ''"
      :title="pickerTitle"
      :options="pickerOptions"
      :current="pickerCurrent"
      @close="closePicker"
      @select="chooseOption"
    />
    <AppUpdateProgress />
    <view v-if="previewSrc" class="cw-image-mask" @tap="previewSrc = ''">
      <image class="cw-image-full" :src="previewSrc" mode="widthFix" />
    </view>
    <GlobalAttentionLayer :current-session-id="sessionId" />
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.cw-chat-screen {
  position: relative;
  // 和列表页一样用视口高度：小窗/分屏时 webview 视口会跟着变，100vh 比
  // 进页面时抓一次的 windowHeight 更可靠；写 100% 会因为父级高度是 auto 而失效。
  height: 100vh;
  overflow: hidden;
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

.cw-conn-banner {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10rpx 24rpx;
  background: var(--warm-soft);
  color: var(--warm-ink);
  font-size: 24rpx;
  border-bottom: 1rpx solid var(--warm-line);
}

.cw-missing-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx 24rpx;
  background: var(--surface);
  border-top: 1rpx solid var(--line);
}

.cw-missing-text {
  flex: 1;
  min-width: 0;
  color: var(--muted);
  font-size: 25rpx;
  line-height: 1.5;
}

.cw-missing-btn {
  flex: none;
  padding: 12rpx 24rpx;
  font-size: 25rpx;
}

</style>
