<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppUpdateProgress from '@/components/AppUpdateProgress.vue'
import ChatApproval from '@/components/ChatApproval.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import ChatPicker, { type PickerOption } from '@/components/ChatPicker.vue'
import ChatQuestion from '@/components/ChatQuestion.vue'
import SessionTodoCard from '@/components/SessionTodoCard.vue'
import SessionQueueList from '@/components/SessionQueueList.vue'
import SessionMoreMenu, { type MoreMenuItem } from '@/components/SessionMoreMenu.vue'
import SessionSubagentsPopover from '@/components/SessionSubagentsPopover.vue'
import type { QueueRow } from '@/components/chat/queue-types'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import ChatRunPanel from '@/components/chat/ChatRunPanel.vue'
import type { ExecutionStep } from '@/components/chat/execution-types'
import { eventTime, fallbackStartOf, openTurnOf } from '@/components/chat/turn-timing'
import {
  buildRunPanels,
  type ChatTimelineItem,
  type RunPanelView,
  type RunStepView,
} from '@/components/chat/turn-model'
import {
  archiveGatewaySession,
  answerGatewayAttention,
  createGatewaySession,
  decideGatewayAttention,
  GatewayError,
  getGatewayChanges,
  getGatewayImage,
  getGatewayPermissionCatalog,
  getGatewaySessionState,
  listGatewayAttentions,
  listGatewayModels,
  listGatewaySessions,
  listGatewayTodos,
  listGatewaySubagents,
  promptGatewaySession,
  readGatewayTimeline,
  renameGatewaySession,
  stopGatewaySession,
  selectGatewaySessionModel,
  setGatewayMode,
  setGatewaySessionPermission,
  updateGatewayQueueItem,
  uploadGatewayAttachment,
  type GatewayAnswer,
  type GatewayAttention,
  type GatewayModelOption,
  type GatewayPromptAttachment,
  type GatewayTodo,
  type GatewayImageRef,
  type GatewayChangesSummary,
  type GatewaySubagent,
  type GatewayTimelineItem,
} from '@/api/gateway'
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, readAttachmentBase64, type PickedAttachment } from '@/services/attachment-picker'
import {
  followGatewaySession,
  type GatewayAssistantStreamFrame,
  type GatewayFollowHandle,
  type GatewayFollowSnapshot,
} from '@/api/gateway-follow'
import { currentBinding, isRelayGateway } from '@/services/bindings'
import { markWorkbenchOnline, probeWorkbenchConnection } from '@/services/connection-status'
import { describeConnectionError, errorText } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'
import {
  accumulateUpwardScroll,
  FOLLOW_RELEASE_FALLBACK_DELTA,
  shouldReleaseFollow,
} from '@/utils/chat-scroll'

type ChatItem = ChatTimelineItem

interface CompletedRun {
  durationMs: number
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
// 子智能体只读模式：URL 带 parent 说明这是子会话，不能输入/排队。
const subagentParent = ref('')
const subagentMode = ref<'one-shot' | 'continuable' | 'unknown'>('unknown')
const subagentTitle = ref('')
const readOnly = computed(() => subagentParent.value !== '')
const subagents = ref<GatewaySubagent[]>([])
const showSubagents = ref(false)
// 「…」气泡菜单：位置按三个点的实际位置量，点外面关闭。
const showMoreMenu = ref(false)
const moreMenuTop = ref(0)
const moreMenuRight = ref(0)
const moreMenuMaxHeight = ref(0)
// 顶部项目切换：列出当前工作台各项目的最近活跃会话。
const showProjectMenu = ref(false)
const projectMenuTop = ref(0)
const projectMenuRight = ref(0)
const projectMenuMaxHeight = ref(0)
const projectMenuItems = ref<MoreMenuItem[]>([])
const projectChoices = ref<Array<{ cwd: string; sessionId: string }>>([])
const currentCwd = ref('')
const moreMenuItems = computed<MoreMenuItem[]>(() =>
  readOnly.value
    ? [{ key: 'refresh', label: '刷新会话' }]
    : [
        { key: 'new', label: '新建会话' },
        { key: 'rename', label: '重命名会话' },
        { key: 'archive', label: '归档会话' },
        { key: 'refresh', label: '刷新会话' },
      ],
)
// 子智能体气泡贴着头部下沿出现，并把剩余高度传给列表，避免遮住标题栏。
const subagentTop = ref(0)
const subagentMaxHeight = ref(0)
const title = ref('会话')
const subtitle = ref('本机工作台')
const messages = ref<ChatItem[]>([])
// 图片按 attachmentId 缓存成 data URL，重复进会话不重复下载。
const imageData = ref<Record<string, string>>({})
const imageLoading = new Set<string>()
// 每轮文件改动摘要按事件 seq 缓存。
const changesSummary = ref<Record<number, GatewayChangesSummary>>({})
const changesLoading = new Set<number>()
const previewSrc = ref('')
// 小窗/分屏下 webview 的 100vh 可能还是全屏高度；用实时 windowHeight 兜住根容器高度。
const screenHeight = ref(0)

function syncScreenHeight(): void {
  try {
    const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
    const height = Number(info.windowHeight)
    screenHeight.value = Number.isFinite(height) && height > 0 ? height : 0
  } catch {
    screenHeight.value = 0
  }
}
// 草稿会话：还没落库，第一条消息发出时才创建。
const draftMode = ref(false)
// 草稿会话里先把模型/权限记在本地，创建会话后再写回 DSH；否则会打到不存在的会话路由。
const draftModel = ref<{ provider: string; model: string; reasoningEffort?: string } | null>(null)
const draftPermission = ref<string | null>(null)
const cursor = ref<number | null>(null)
const running = ref(false)
const loading = ref(true)
const sending = ref(false)
// 发送失败时把正文和附件放回输入区，避免用户重打。
const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null)
const error = ref('')
const anchor = ref('')
// 补历史时不用 scroll-into-view 跳回去（会先闪一下再跳），改成量出新增内容高度后
// 直接把 scroll-top 补偿到原来的消息位置。
const scrollTopValue = ref(0)
// 流式输出时用瞬时贴底，只有用户主动回到底部（点「最新」、发送消息）才带动画。
const scrollAnimated = ref(false)
// 用户往上翻历史时不抢滚动位置；回到底部后恢复自动跟随。
const stickToBottom = ref(true)
const showJump = ref(false)
// 首屏只展示最新 3 条；到顶继续下拉时再按 beforeSeq 往前补历史。
const hasMoreHistory = ref(false)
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
// assistant-stream 的增量文本单独渲染，避免每个 token 都去改时间线数组。
const liveAssistant = ref('')
const liveReasoning = ref('')
const liveStreaming = ref(false)
const liveFlushing = ref(false)
// 当前执行卡：工具步骤只保留这一轮，结束后清空，避免下一轮继续显示上一轮的命令。
const execSteps = ref<ExecutionStep[]>([])
const execStartedAt = ref<number | null>(null)
// 一轮结束后把用时挂到该轮第一条 assistant 消息的 seq 上，滚动/轮询刷新后仍保留「已完成」。
const completedRuns = ref<Record<number, CompletedRun>>({})
const execAnchorSeq = ref<number | null>(null)
// 手机端接管提问时，待回答的问题由桥的 attention 队列推送；一次只处理当前会话的一条。
const attention = ref<GatewayAttention | null>(null)
// 其他会话的待处理项：当前页不渲染，但必须给入口，否则 15 秒后会被桥自动取消。
const foreignAttention = ref<{ sessionId: string; count: number } | null>(null)
const answering = ref(false)
// 自由窗口/分屏下 vh 不可靠：弹层出现时量一次实际可视高度，卡片按 px 限制并在内部滚动。
const questionMaxHeight = ref(0)
const questionCardStyle = computed(() =>
  questionMaxHeight.value > 0 ? { maxHeight: `${questionMaxHeight.value}px` } : {},
)

function measureQuestionCard(): void {
  if (!attention.value) return
  void nextTick(() => {
    uni.createSelectorQuery()
      .select('.cw-question-layer')
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        const height = rect && typeof rect.height === 'number' ? rect.height : 0
        if (height <= 0) return
        const info = uni.getSystemInfoSync()
        const rpx = (info.windowWidth || 375) / 750
        const safe = (info as { safeAreaInsets?: { bottom?: number } }).safeAreaInsets?.bottom ?? 0
        questionMaxHeight.value = Math.max(200, Math.floor(height - 48 * rpx - safe))
      })
      .exec()
  })
}

watch(attention, (value) => {
  if (value) measureQuestionCard()
  else questionMaxHeight.value = 0
})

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

/** 完成用时按「该轮第一条 assistant 的 seq」索引，历史轮次和刚跑完的轮次共用。 */
const completedDurations = computed<Record<number, number>>(() => {
  const durations: Record<number, number> = {}
  for (const [seq, run] of Object.entries(completedRuns.value)) durations[Number(seq)] = run.durationMs
  return durations
})

/** 实时工具步骤：follow 事件里的 callId 与消息工具行共用同一套 key，合并时不会重复。 */
const liveToolSteps = computed<RunStepView[]>(() =>
  execSteps.value.map((step) => ({
    key: step.key.startsWith('tool-') ? step.key : `tool-${step.key}`,
    kind: 'tool' as const,
    label: step.label,
    summary: step.meta ?? '',
    status: step.status,
  })),
)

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
let pollTimer: ReturnType<typeof setInterval> | null = null
// SSE 长连接负责 token 级增量；断开时退回 1s 轮询，保证最终时间线仍然完整。
let follow: GatewayFollowHandle | null = null
let followStopped = true
let followRetryTimer: ReturnType<typeof setTimeout> | null = null
let followRetryDelay = 1_000
let liveScrollTimer: ReturnType<typeof setTimeout> | null = null
let liveFlushTimer: ReturnType<typeof setTimeout> | null = null
// 提交答案后，服务端要等 Agent 真正开跑才把 running 置为 true；这段窗口内不能立刻停表。
let keepPollingUntil = 0
// 桌面端可能修改会话模型/权限；列表摘要只做低频同步，避免每次 1s 轮询都拉 142 个会话。
let summarySyncedAt = 0
let attentionPolling = false
let attentionTimer: ReturnType<typeof setInterval> | null = null
// 中继地址没有流式通道，只能靠轮询；空闲时放慢到 2 秒，运行中回到 1 秒。
let relayPolling = false
let pollDelayMs = 1_000
// 离线后定时再探一次：网络恢复/桌面端重开时绿点能自己回来，不用用户重进页面。
let connectionProbeTimer: ReturnType<typeof setTimeout> | null = null
// 记录上一次滚动位置，只对「手指正在滑/刚滑完」的滚动做方向判断；不依赖 scrollHeight 与视口高度换算。
let lastScrollTop = 0
// 连续上滑累计像素：慢速拖动每次回调只有几像素，靠累计才能识别出用户真的在往上翻。
let scrollUpDistance = 0
// 手指是否按在滚动区上；按住期间以及刚松手的惯性阶段，自动贴底要让路。
let userTouching = false
let lastTouchAt = 0
// 手指移动超过阈值就取消长按复制，避免滚动列表时误触「已复制」。
let copyTimer: ReturnType<typeof setTimeout> | null = null
let copyStart: { x: number; y: number; text: string } | null = null
// 首屏 onShow 与 onLoad 前后脚触发，没有 onHide 配对；只有真正离开过页面才刷新。
let hasHidden = false
let keyboardHandler: ((result: { height: number }) => void) | null = null
let resizeHandler: (() => void) | null = null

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
      // 问题卡里的输入框也会顶起键盘，弹层高度要跟着重量一次。
      if (attention.value) measureQuestionCard()
    }
    uni.onKeyboardHeightChange(keyboardHandler)
  }
  if (typeof uni.onWindowResize === 'function') {
    // 自由窗口拖拽/分屏会实时改变可视高度：根容器跟着重算，弹层也重新量。
    resizeHandler = () => {
      syncScreenHeight()
      measureQuestionCard()
    }
    uni.onWindowResize(resizeHandler)
  }
  syncScreenHeight()
  void load()
})

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  // 从后台/小窗回来时窗口尺寸可能已经变了，重新同步根容器高度。
  syncScreenHeight()
  // 部分基座 onShow 时窗口还没完成重排，稍后再量一次。
  setTimeout(syncScreenHeight, 300)
  // 会话页在前台时由手机接管提问；离开页面立即还给桌面，避免问题被手机静默吞掉。
  void activateAttentionBridge()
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
  stopPolling()
  stopAttentionPolling()
  stopFollowing()
  stopTodoPolling()
  stopConnectionProbe()
  void setGatewayMode('passthrough').catch(() => {
    // 模式切回失败不阻塞页面离开；下次进入会重新尝试接管。
  })
})

onUnload(() => {
  stopPolling()
  stopAttentionPolling()
  stopFollowing()
  stopTodoPolling()
  stopConnectionProbe()
  if (keyboardHandler) {
    if (typeof uni.offKeyboardHeightChange === 'function') {
      uni.offKeyboardHeightChange(keyboardHandler)
    }
    keyboardHandler = null
  }
  if (typeof uni.offWindowResize === 'function') {
    if (resizeHandler !== null) uni.offWindowResize(resizeHandler)
    resizeHandler = null
  }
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
    const reasoning = typeof item.reasoning === 'string' ? item.reasoning.trim() : ''
    if (text === '' && reasoning === '') return
    // 工具事件会同时来自历史时间线和实时 follow，统一按 callId 归并，
    // 避免同一个工具调用在消息流里出现两次。
    const key = item.kind === 'tool' && item.callId ? `tool-${item.callId}` : `${item.seq ?? index}-${item.kind}`
    if (item.kind === 'user') {
      if (isInjectedContext(text)) return
      result.push({
        key,
        role: 'user',
        text,
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
      })
      return
    }
    if (item.kind === 'assistant') {
      const previous = result[result.length - 1]
      if (previous?.role === 'assistant') {
        if (text !== '' && !previous.text.includes(text)) previous.text = `${previous.text}\n\n${text}`
        if (reasoning !== '') previous.reasoning = previous.reasoning ? `${previous.reasoning}\n\n${reasoning}` : reasoning
        return
      }
      result.push({
        key,
        role: 'assistant',
        text,
        ...(reasoning !== '' ? { reasoning } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
      return
    }
    if (item.kind === 'tool') {
      // 工具行不再单独铺卡片，交给每轮顶部的执行摘要；运行中的也保留，
      // 轮询刷新时能就地更新状态，不会先消失再出现。
      result.push({
        key,
        role: 'tool',
        text,
        seq: item.seq,
        toolLabel: TOOL_LABELS[item.toolName || ''] ?? item.toolName ?? '工具调用',
        toolMeta: toolArgumentOf(item),
        toolStatus: item.status === 'error' ? 'error' : item.status === 'ok' ? 'ok' : 'running',
        ...(typeof item.arguments === 'string' && item.arguments !== '' ? { toolCommand: item.arguments } : {}),
        ...(typeof item.result === 'string' && item.result !== '' ? { toolResult: item.result } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
      })
      return
    }
    if (item.kind === 'changes') {
      result.push({ key, role: 'note', text: '', seq: item.seq, ...(typeof item.seq === 'number' ? { changesSeq: item.seq } : {}) })
      return
    }
    if (item.kind === 'approval') {
      result.push({
        key,
        role: 'note',
        text: `等待桌面端审批：${text}`,
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
    }
  })
  return result
}

function mergeAdjacentAssistants(items: ChatItem[]): ChatItem[] {
  const merged: ChatItem[] = []
  for (const item of items) {
    const previous = merged[merged.length - 1]
    if (item.role === 'assistant' && previous?.role === 'assistant') {
      if (item.text !== '' && !previous.text.includes(item.text)) previous.text = `${previous.text}\n\n${item.text}`
      if (item.reasoning) previous.reasoning = previous.reasoning ? `${previous.reasoning}\n\n${item.reasoning}` : item.reasoning
      continue
    }
    merged.push(item)
  }
  return merged
}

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

interface ApplyTimelineResult {
  total: number
  shown: number
  /** 截断之外还有更早的对话轮次；工具、思考、提示条不算轮次。 */
  hasEarlier: boolean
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

/**
 * 只按「用户消息」切轮次：思考、工具调用、提示条再多，也不该被当成"还有更早历史"。
 */
function limitToLastTurns(items: ChatItem[], turns: number): { kept: ChatItem[]; hasEarlier: boolean } {
  const userIndexes: number[] = []
  items.forEach((item, index) => {
    if (item.role === 'user') userIndexes.push(index)
  })
  if (userIndexes.length <= turns) return { kept: items, hasEarlier: false }
  return { kept: items.slice(userIndexes[userIndexes.length - turns]), hasEarlier: true }
}

function applyTimeline(items: GatewayTimelineItem[], limitLatest = 0): ApplyTimelineResult {
  recordCompletedRuns(items)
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
  const merged = mergeAdjacentAssistants(Array.from(byKey.values()))
  const { kept: limited, hasEarlier } = limitLatest > 0
    ? limitToLastTurns(merged, limitLatest)
    : { kept: merged, hasEarlier: false }
  // 服务端时间线偶尔比本地乐观消息晚一拍；在它回显前保留本地那条，避免发送后气泡闪一下消失。
  const pending = messages.value.filter((item) => item.key.startsWith('local-'))
  const echoed = new Set(limited.filter((item) => item.role === 'user').map((item) => item.text))
  messages.value = [...limited, ...pending.filter((item) => !echoed.has(item.text))]
  void hydrateImages(items)
  void hydrateChanges(items)
  return { total: merged.length, shown: limited.length, hasEarlier }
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
        imageData.value = { ...imageData.value, [id]: `data:${result.mediaType || ref.mediaType};base64,${result.data}` }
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
  if (src) previewSrc.value = src
}

/** 拉取时间线里出现的每轮改动摘要。 */
async function hydrateChanges(items: GatewayTimelineItem[]): Promise<void> {
  for (const item of items) {
    if (item.kind !== 'changes' || typeof item.seq !== 'number') continue
    const seq = item.seq
    if (changesSummary.value[seq] || changesLoading.has(seq)) continue
    changesLoading.add(seq)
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

/** 某条消息前的执行摘要对应的文件改动；没有改动时返回 null。 */
function changesForRun(index: number): GatewayChangesSummary | null {
  const panel = runPanelOf(index)
  if (!panel || panel.changesSeq === undefined) return null
  return changesSummary.value[panel.changesSeq] ?? null
}

/** 事件时间可能是秒或毫秒，统一成毫秒。 */
function normalizeTimeMs(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return value < 1_000_000_000_000 ? value * 1000 : value
}

/** 聊天记录的时间标签：固定 HH:mm，和桌面端消息底部一致。 */
function messageTimeOf(value?: number): string {
  const ms = normalizeTimeMs(value)
  if (ms === 0) return ''
  const date = new Date(ms)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 子智能体会话的 durable 地址参数；普通会话返回空对象。 */
function addressOptions(): { parentSessionId?: string; mode?: 'one-shot' | 'continuable' | 'unknown' } {
  return subagentParent.value === '' ? {} : { parentSessionId: subagentParent.value, mode: subagentMode.value }
}

async function load(): Promise<void> {
  if (draftMode.value) return
  loading.value = true
  historyReady.value = false
  error.value = ''
  try {
    const [state, timeline, summaries] = await Promise.all([
      readOnly.value ? Promise.resolve(null) : getGatewaySessionState(sessionId.value),
      readGatewayTimeline(sessionId.value, { maxMessages: 30, ...addressOptions() }),
      readOnly.value ? Promise.resolve(null) : listGatewaySessions().catch(() => null),
    ])
    const applied = applyTimeline(timeline.items, 3)
    hasMoreHistory.value = timeline.hasMore === true || applied.hasEarlier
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
    // 首屏只有 3 轮时内容可能不够滚：不需要等用户上滑，自动补到可滚动为止。
    if (hasMoreHistory.value && messages.value.length < 12) void autoFillHistory()
    // 只有正在生成时才轮询；空闲会话打开后不再每秒请求 Gateway。
    if (running.value) startPolling()
    startFollowing()
    if (!readOnly.value) {
      void refreshSubagents()
      startTodoPolling()
    }
  } catch (cause) {
    error.value = describeConnectionError(cause)
    loading.value = false
  }
}

async function refresh(force = false): Promise<void> {
  if (!loaded || polling) return
  polling = true
  try {
    // 子智能体会话只读：state/prompt 不适用，只补时间线增量。
    if (readOnly.value) {
      const timeline = await readGatewayTimeline(sessionId.value, { maxMessages: 30, timeoutMs: 12_000, ...addressOptions() })
      applyTimeline(timeline.items)
      cursor.value = timeline.cursor ?? cursor.value
      if (stickToBottom.value) await autoScrollToBottom()
      return
    }
    // 中继离线时请求会挂在服务端排队（最长 25–30 秒）；轮询用短超时快速失败，
    // 不让一条状态请求长时间占住 App 到服务器的连接。
    const state = await getGatewaySessionState(sessionId.value, 8_000)
    const changed = force || state.cursor !== cursor.value
    let latestItems: GatewayTimelineItem[] | null = null
    if (changed) {
      const timeline = await readGatewayTimeline(sessionId.value, { maxMessages: 30, timeoutMs: 12_000, ...addressOptions() })
      latestItems = timeline.items
      applyTimeline(timeline.items)
      cursor.value = timeline.cursor ?? state.cursor
      if (stickToBottom.value) await autoScrollToBottom()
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
    if (!online.value) online.value = true
    markWorkbenchOnline()
    // 桌面端可能改了模型/权限；低频同步会话摘要，让手机和桌面端保持一致。
    void syncSessionMeta()
    // 跑完最后一轮就停表，避免空闲页面一直空转请求；中继链路没有 follow，只能一直轮询。
    if (running.value) startPolling(1_000)
    else if (relayPolling) startPolling(2_000)
    else if (Date.now() >= keepPollingUntil) stopPolling()
  } catch {
    // 轮询失败保持上一帧内容，不打断阅读。
  } finally {
    polling = false
  }
}

function startPolling(delay = 1_000): void {
  if (pollTimer) {
    if (pollDelayMs === delay) return
    clearInterval(pollTimer)
    pollTimer = null
  }
  // 桌面端是流式推送；Gateway 只暴露 timeline 快照，用轮询接近流式观感。
  // 中继链路上空闲时放慢到 2 秒，少和健康检查、发送请求抢通道。
  pollDelayMs = delay
  pollTimer = setInterval(() => void refresh(), delay)
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

/**
 * 底部任务卡片 + 排队区：todo 投影只读展示，queue 支持编辑/删除/立即插队。
 * 运行中每 2.5 秒拉一次；两者都为空且本会话空闲时停止，不额外常驻轮询。
 */
const todos = ref<GatewayTodo[]>([])
const queue = ref<QueueRow[]>([])
let todoTimer: ReturnType<typeof setTimeout> | null = null
let todoPolling = false
let queuePolling = false
let todoStopped = true

async function refreshTodos(): Promise<void> {
  if (todoPolling || sessionId.value === '') return
  todoPolling = true
  try {
    todos.value = await listGatewayTodos(sessionId.value, 8_000)
  } catch {
    // 任务接口失败不影响聊天，下一轮再试。
  } finally {
    todoPolling = false
  }
}

async function refreshQueue(): Promise<void> {
  if (queuePolling || sessionId.value === '') return
  queuePolling = true
  try {
    const state = await getGatewaySessionState(sessionId.value, 8_000)
    if (Array.isArray(state.queue)) {
      queue.value = state.queue
        .filter((item) => item && typeof item.id === 'string' && item.id !== '')
        .map((item) => ({
          id: String(item.id),
          placement: String(item.placement ?? 'queued'),
          content: Array.isArray(item.content) ? item.content : [],
        }))
    }
  } catch {
    // 队列接口失败不影响聊天，下一轮再试。
  } finally {
    queuePolling = false
  }
}

function scheduleTodoPolling(delay = 2_500): void {
  if (todoStopped || todoTimer !== null) return
  todoTimer = setTimeout(async () => {
    todoTimer = null
    if (todoStopped) return
    await Promise.all([refreshTodos(), refreshQueue()])
    if (running.value) void refreshSubagents()
    if (running.value || sending.value || todos.value.length > 0 || queue.value.length > 0) scheduleTodoPolling()
  }, delay)
}

function startTodoPolling(): void {
  todoStopped = false
  void refreshTodos()
  void refreshQueue()
  scheduleTodoPolling()
}

function stopTodoPolling(): void {
  todoStopped = true
  if (todoTimer !== null) {
    clearTimeout(todoTimer)
    todoTimer = null
  }
}

async function refreshSubagents(): Promise<void> {
  if (readOnly.value || sessionId.value === '') return
  try {
    subagents.value = await listGatewaySubagents(sessionId.value, 8_000)
  } catch {
    // 子智能体目录读不到不影响聊天，下一轮再试。
  }
}

function measureSubagentAnchor(): Promise<void> {
  return new Promise((resolve) => {
    const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
    const windowHeight = Number(info.windowHeight) || 600
    const fallback = (): void => {
      const status = Number(info.statusBarHeight) || 0
      const rpx = (Number(info.windowWidth) || 375) / 750
      subagentTop.value = status + 104 * rpx
      subagentMaxHeight.value = Math.max(240, windowHeight - subagentTop.value - 16)
      resolve()
    }
    try {
      uni.createSelectorQuery()
        .select('.cw-head')
        .boundingClientRect((result) => {
          const rect = Array.isArray(result) ? result[0] : result
          const bottom = rect && typeof rect.bottom === 'number' ? rect.bottom : 0
          if (bottom <= 0) {
            fallback()
            return
          }
          subagentTop.value = bottom + 6
          subagentMaxHeight.value = Math.max(240, windowHeight - subagentTop.value - 16)
          resolve()
        })
        .exec()
    } catch {
      fallback()
    }
  })
}

async function toggleSubagents(): Promise<void> {
  if (showSubagents.value) {
    showSubagents.value = false
    return
  }
  await measureSubagentAnchor()
  showSubagents.value = true
  void refreshSubagents()
}

function openSubagent(child: GatewaySubagent): void {
  showSubagents.value = false
  const name = child.label || child.name || '子智能体'
  uni.navigateTo({
    url: `/pages/session/index?id=${encodeURIComponent(child.id)}&parent=${encodeURIComponent(sessionId.value)}&mode=${encodeURIComponent(child.mode)}&name=${encodeURIComponent(name)}`,
  })
}

watch(running, (value) => {
  if (value) startTodoPolling()
})

// 每条排队消息操作期间的忙标记：按钮立即置灰并拦住重复点击，避免「没反应→多点几次」。
const queueBusy = ref<string[]>([])

function queueItemBusy(id: string): boolean {
  return queueBusy.value.includes(id)
}

function setQueueBusy(id: string, busy: boolean): void {
  if (busy) {
    if (!queueBusy.value.includes(id)) queueBusy.value = [...queueBusy.value, id]
    return
  }
  queueBusy.value = queueBusy.value.filter((value) => value !== id)
}

async function editQueueItem(item: QueueRow, text: string): Promise<void> {
  if (queueItemBusy(item.id)) return
  setQueueBusy(item.id, true)
  try {
    await updateGatewayQueueItem(sessionId.value, item.id, { action: 'edit', text })
    toast('已修改')
    await refreshQueue()
  } catch (cause) {
    toast(errorText(cause, '修改排队消息失败'))
  } finally {
    setQueueBusy(item.id, false)
  }
}

async function removeQueueItem(item: QueueRow): Promise<void> {
  if (queueItemBusy(item.id)) return
  setQueueBusy(item.id, true)
  try {
    await updateGatewayQueueItem(sessionId.value, item.id, { action: 'remove' })
    toast('已删除')
    await refreshQueue()
  } catch (cause) {
    toast(errorText(cause, '删除排队消息失败'))
  } finally {
    setQueueBusy(item.id, false)
  }
}

async function steerQueueItem(item: QueueRow): Promise<void> {
  if (queueItemBusy(item.id)) return
  setQueueBusy(item.id, true)
  try {
    await updateGatewayQueueItem(sessionId.value, item.id, { action: 'steer' })
    toast('已插队')
    await refreshQueue()
    if (stickToBottom.value) void pinToBottom()
  } catch (cause) {
    // 当前轮已经结束（或刚好结束）时 DSH 会拒绝 steer；排队消息本来就会按顺序执行，不用报成错误。
    const message = cause instanceof GatewayError && /steer/i.test(cause.message)
      ? '当前任务已结束，排队消息会按顺序执行'
      : errorText(cause, '插队失败')
    toast(message)
  } finally {
    setQueueBusy(item.id, false)
  }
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

function scheduleLiveScroll(): void {
  // 用户按住滚动区时直接不排程：松手后下一段输出会重新排队，不会在手指底下抢滚动。
  if (!stickToBottom.value || userTouching || liveScrollTimer !== null) return
  liveScrollTimer = setTimeout(() => {
    liveScrollTimer = null
    // 排程到执行之间用户可能已经上滑；执行时再确认一次贴底意愿，不能拿旧状态把人拖回底部。
    if (!stickToBottom.value || userTouching) return
    void autoScrollToBottom()
  }, 80)
}

function clearLiveTimer(): void {
  if (liveFlushTimer !== null) {
    clearTimeout(liveFlushTimer)
    liveFlushTimer = null
  }
}

function clearLiveMessage(): void {
  clearLiveTimer()
  liveAssistant.value = ''
  liveReasoning.value = ''
  liveStreaming.value = false
  liveFlushing.value = false
}

function handleAssistantStream(frame: GatewayAssistantStreamFrame): void {
  if (frame.type === 'start') {
    clearLiveTimer()
    liveAssistant.value = ''
    liveReasoning.value = ''
    liveStreaming.value = true
    liveFlushing.value = false
    running.value = true
    return
  }
  if (frame.type === 'chunk') {
    const chunk = frame.chunk
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
      liveAssistant.value += chunk.text
      liveStreaming.value = true
      scheduleLiveScroll()
    } else if (chunk?.type === 'reasoning-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
      liveReasoning.value += chunk.text
      liveStreaming.value = true
      scheduleLiveScroll()
    }
    return
  }
  if (frame.type === 'end') {
    liveStreaming.value = false
    if (liveAssistant.value === '' && liveReasoning.value === '') return
    // 流结束后 DSH 才把 assistant 消息写进时间线；留一小段重叠窗口，
    // 等 refresh 拿到最终消息再撤掉临时气泡，避免正文/思考闪一下就消失。
    liveFlushing.value = true
    clearLiveTimer()
    liveFlushTimer = setTimeout(() => {
      liveFlushTimer = null
      clearLiveMessage()
      void refresh(true)
    }, 800)
  }
}

function handleFollowSnapshot(snapshot: GatewayFollowSnapshot): void {
  const compact = messages.value.length <= 3 && hasMoreHistory.value
  const applied = applyTimeline(snapshot.items, compact ? 3 : 0)
  hasMoreHistory.value = snapshot.hasMore || applied.hasEarlier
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
  if (stickToBottom.value) scheduleLiveScroll()
}

const TOOL_LABELS: Record<string, string> = {
  bash: '运行命令',
  shell: '运行命令',
  run_command: '运行命令',
  terminal: '运行命令',
  read: '读取文件',
  read_file: '读取文件',
  write: '写入文件',
  write_file: '写入文件',
  edit: '编辑文件',
  grep: '搜索内容',
  glob: '查找文件',
  web_search: '搜索网页',
  web_fetch: '读取网页',
  todo_write: '更新计划',
}

function truncate(value: string, max = 72): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/** 从工具参数里挑一段最能说明当前动作的值，放在执行卡的标题下。 */
function toolArgumentOf(item: GatewayTimelineItem): string {
  let value: unknown = item.arguments
  if (typeof value === 'string') {
    const raw = value.trim()
    if (raw === '') return ''
    try {
      value = JSON.parse(raw)
    } catch {
      return truncate(raw)
    }
  }
  if (value === null || typeof value !== 'object') return ''
  const record = value as Record<string, unknown>
  for (const key of ['command', 'file_path', 'pattern', 'path', 'query', 'url', 'description', 'prompt']) {
    const next = record[key]
    if (typeof next === 'string' && next.trim() !== '') return truncate(next.trim())
  }
  const queries = record.queries
  if (Array.isArray(queries) && typeof queries[0] === 'string' && queries[0].trim() !== '') {
    return truncate(queries[0].trim())
  }
  return ''
}

function executionStepOf(item: GatewayTimelineItem): Pick<ExecutionStep, 'label' | 'meta'> {
  const name = item.toolName || ''
  return {
    label: TOOL_LABELS[name] ?? (name || '执行工具'),
    meta: toolArgumentOf(item),
  }
}

function beginExecution(at?: number): void {
  execStartedAt.value = eventTime(at)
  execAnchorSeq.value = null
  running.value = true
}

function finishExecution(at?: number): void {
  const startedAt = execStartedAt.value
  if (startedAt !== null) {
    const durationMs = Math.max(0, eventTime(at) - startedAt)
    const lastAssistant = [...messages.value].reverse().find((item) => item.role === 'assistant')
    const anchorSeq = execAnchorSeq.value ?? lastAssistant?.seq
    if (anchorSeq !== undefined) {
      completedRuns.value = {
        ...completedRuns.value,
        [anchorSeq]: { durationMs },
      }
    }
  }
  running.value = false
  execStartedAt.value = null
  execAnchorSeq.value = null
  execSteps.value = []
}

function trackExecutionStep(item: GatewayTimelineItem): void {
  const key = item.callId || `tool-${item.seq ?? execSteps.value.length}`
  const detail = executionStepOf(item)
  const existing = execSteps.value.find((step) => step.key === key)
  const status: ExecutionStep['status'] = item.status === 'error'
    ? 'error'
    : item.status === 'ok'
      ? 'ok'
      : 'running'
  if (existing) {
    existing.label = detail.label
    // tool/result 往往不带 arguments，不能把 tool/call 已经展示的命令/路径清空。
    if (detail.meta) existing.meta = detail.meta
    existing.status = status
    return
  }
  // tool/result 可能与 tool/call 断线错过；没有起始步骤时补一条完结记录。
  execSteps.value.push({ key, ...detail, status })
  if (execSteps.value.length > 12) execSteps.value.splice(0, execSteps.value.length - 12)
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
  if (stickToBottom.value) scheduleLiveScroll()
}

function scheduleFollowReconnect(): void {
  if (followStopped || followRetryTimer !== null) return
  followRetryTimer = setTimeout(() => {
    followRetryTimer = null
    startFollowing()
  }, followRetryDelay)
  followRetryDelay = Math.min(followRetryDelay * 2, 10_000)
}

function startFollowing(): void {
  if (follow !== null || sessionId.value === '') return
  // 中继地址没有流式通道：follow 会被整包缓冲，25 秒后才以错误结束，
  // 既拿不到增量，又占住一条桌面端中继通道。这里直接退回轮询。
  if (isRelayGateway()) {
    relayPolling = true
    startPolling(running.value ? 1_000 : 2_000)
    return
  }
  followStopped = false
  follow = followGatewaySession(sessionId.value, {
    onOpen: () => {
      followRetryDelay = 1_000
      // 断线重连后状态可能已经翻篇（期间漏了 turn/end）：拉一次 state 对账，
      // 避免「正在执行」的计时一直往上涨。
      if (loaded) void refresh(true)
    },
    onSnapshot: handleFollowSnapshot,
    onEvent: handleFollowEvent,
    onAssistantStream: handleAssistantStream,
    onError: () => {
      follow = null
      scheduleFollowReconnect()
    },
    onClose: () => {
      follow = null
      scheduleFollowReconnect()
    },
  }, { maxMessages: 30, ...addressOptions() })
}

function stopFollowing(): void {
  followStopped = true
  relayPolling = false
  if (followRetryTimer !== null) {
    clearTimeout(followRetryTimer)
    followRetryTimer = null
  }
  follow?.stop()
  follow = null
  if (liveScrollTimer !== null) {
    clearTimeout(liveScrollTimer)
    liveScrollTimer = null
  }
  clearLiveMessage()
}

async function refreshAttentions(): Promise<void> {
  if (attentionPolling || sessionId.value === '') return
  attentionPolling = true
  try {
    const items = await listGatewayAttentions()
    const pending = items.filter((item) => {
      if (item.status !== 'pending') return false
      if (item.kind === 'question') return item.questions.length > 0
      return item.kind === 'approval'
    })
    const next = pending.find((item) => item.sessionId === sessionId.value)
    attention.value = next ?? null
    const others = pending.filter((item) => item.sessionId !== sessionId.value)
    foreignAttention.value = others.length > 0
      ? { sessionId: others[0].sessionId, count: others.length }
      : null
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

/** 其他会话有等待确认的提问/审批：跳到那个会话再展示卡片。 */
function openForeignAttention(): void {
  const target = foreignAttention.value
  if (!target) return
  uni.redirectTo({ url: `/pages/session/index?id=${encodeURIComponent(target.sessionId)}` })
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
  // 先收起卡片再发请求：回答接口只需把答案交给桥，不能因为后续刷新慢
  // 让用户一直盯着「提交中」。失败时再把卡片放回来。
  attention.value = null
  try {
    await answerGatewayAttention(current.id, answers)
    toast('已提交')
    // 回答后 Agent 会立刻开始下一轮；先启动轮询并给 running 一个宽限窗口，回复才能自动出现。
    keepPollingUntil = Date.now() + 60_000
    startPolling()
    void refreshAttentions()
    void refresh(true)
  } catch (cause) {
    attention.value = current
    toast(errorText(cause, '提交失败，请重试'))
  } finally {
    answering.value = false
  }
}

async function submitApproval(decision: 'allow' | 'reject' | 'cancel'): Promise<void> {
  const current = attention.value
  if (!current || current.kind !== 'approval' || answering.value) return
  answering.value = true
  attention.value = null
  try {
    await decideGatewayAttention(current.id, decision)
    toast(decision === 'allow' ? '已允许' : '已拒绝')
    keepPollingUntil = Date.now() + 60_000
    startPolling()
    void refreshAttentions()
    void refresh(true)
  } catch (cause) {
    attention.value = current
    toast(errorText(cause, '提交失败，请重试'))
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
  if (!connection.online) scheduleConnectionProbe()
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

/** 用户明确要回到底部（发送、点「最新」、首次加载）：重新打开自动贴底。 */
async function pinToBottom(animate = false): Promise<void> {
  stickToBottom.value = true
  showJump.value = false
  scrollUpDistance = 0
  await scrollToAnchor(animate)
}

/**
 * 流式输出、轮询和工具事件触发的自动贴底。
 * 执行前重新确认贴底意愿：排程之后用户可能已经开始上滑，不能拿旧状态把人拖回底部。
 */
async function autoScrollToBottom(): Promise<void> {
  if (!stickToBottom.value || userTouching) return
  await scrollToAnchor(false)
}

async function scrollToAnchor(animate: boolean): Promise<void> {
  scrollAnimated.value = animate
  await nextTick()
  // scroll-into-view 只有值真正变化才会滚动；先清空再设目标，重复贴底才生效。
  anchor.value = ''
  await nextTick()
  anchor.value = 'chat-bottom'
}

function onScroll(event: Event): void {
  const detail = (event as unknown as { detail?: { scrollTop?: number } }).detail
  const top = detail?.scrollTop
  if (typeof top !== 'number') return
  const delta = top - lastScrollTop
  lastScrollTop = top
  // 只有手指参与（含刚松手的惯性）才可能是用户上滑；正文自己变长变短、程序化贴底
  // 也会产生滚动事件，把它们当成「离开底部」会让跟随莫名其妙地停掉。
  const fingerScrolling = userTouching || Date.now() - lastTouchAt < 800
  // scrolltoupper 只在「越过」上边界时触发；如果上一页补完仍停在上边界内，
  // 用户继续上拉不会再触发事件，这里用滚动位置兜底，避免必须点一下提示才能加载。
  if (fingerScrolling && top <= 8 && historyReady.value && hasMoreHistory.value) void loadHistory()
  if (!fingerScrolling) {
    // 兜底：个别基座收不到触摸事件时，退化回大阈值判断，至少不会完全卡死跟随。
    if (delta <= -FOLLOW_RELEASE_FALLBACK_DELTA) {
      stickToBottom.value = false
      showJump.value = true
    }
    return
  }
  scrollUpDistance = accumulateUpwardScroll(scrollUpDistance, delta)
  if (!shouldReleaseFollow(scrollUpDistance)) return
  scrollUpDistance = 0
  stickToBottom.value = false
  showJump.value = true
}

function onTouchStart(): void {
  userTouching = true
  lastTouchAt = Date.now()
  scrollUpDistance = 0
}

function onTouchEnd(): void {
  userTouching = false
  lastTouchAt = Date.now()
}

function onScrollToLower(): void {
  stickToBottom.value = true
  showJump.value = false
}

function messageElementId(key: string): string {
  return `msg-${key}`
}

/** 首屏内容不够滚时自动往前补，最多补 3 页，避免第一次上滑没有可滚动距离。 */
async function autoFillHistory(): Promise<void> {
  let pages = 0
  while (pages < 3 && hasMoreHistory.value && messages.value.length < 12) {
    const before = messages.value.length
    await loadHistory()
    if (messages.value.length === before) break
    pages += 1
  }
}

async function loadHistory(): Promise<void> {
  if (!hasMoreHistory.value || loadingHistory.value || loading.value) return
  const firstSeq = messages.value.find((item) => item.seq !== undefined)?.seq
  if (firstSeq === undefined) {
    hasMoreHistory.value = false
    return
  }
  loadingHistory.value = true
  // 工具行不再单独渲染，锚点必须落在真正有 DOM 的 user/assistant 上，
  // 否则补历史后找不到元素，位置会跳。
  const anchorKey = messages.value.find(
    (item) => item.role === 'user' || (item.role === 'assistant' && item.text !== ''),
  )?.key
  const anchorId = anchorKey ? messageElementId(anchorKey) : ''
  try {
    const page = await readGatewayTimeline(sessionId.value, {
      maxMessages: 30,
      beforeSeq: firstSeq,
      ...addressOptions(),
    })
    const older = toChatItems(page.items)
    const existing = new Set(messages.value.map((item) => item.key))
    const unique = older.filter((item) => !existing.has(item.key))
    if (unique.length === 0) {
      hasMoreHistory.value = false
      return
    }
    // 记录插入前锚点消息在视口里的位置，插入后再量一次，把滚动位置补回原处；
    // 这样读者视线里那条消息不会动，也不会出现先跳到最旧、再跳回来的闪屏。
    const beforeTop = anchorId !== '' ? await elementTopOf(anchorId) : null
    messages.value = [...unique, ...messages.value]
    hasMoreHistory.value = page.hasMore === true
    await nextTick()
    if (anchorId !== '' && beforeTop !== null) {
      const afterTop = await elementTopOf(anchorId)
      if (afterTop !== null) {
        const delta = afterTop - beforeTop
        if (Math.abs(delta) > 1) {
          const target = Math.max(0, lastScrollTop + delta)
          scrollAnimated.value = false
          // scroll-top 只在绑定值变化时生效：上一页补偿后绑定值可能残留成和这次
          // 目标相同的数字，直接赋值会被当成「没变化」而忽略，视图停在顶部，
          // 下一次上拉就再也触发不了 scrolltoupper。先把绑定值对齐当前真实位置。
          if (scrollTopValue.value !== lastScrollTop) {
            scrollTopValue.value = lastScrollTop
            await nextTick()
          }
          scrollTopValue.value = target
          lastScrollTop = target
        }
      }
    }
  } catch (cause) {
    toast(errorText(cause, '加载历史失败'))
  } finally {
    loadingHistory.value = false
  }
}

/** 量一个消息节点在视口里的 top；节点还没渲染时返回 null。 */
function elementTopOf(elementId: string): Promise<number | null> {
  return new Promise((resolve) => {
    uni.createSelectorQuery()
      .select(`#${elementId}`)
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        resolve(rect && typeof rect.top === 'number' ? rect.top : null)
      })
      .exec()
  })
}

function onScrollToUpper(): void {
  // 只认用户自己的上滑：进入会话时的定位、轮询重排都不该自动补一页历史。
  if (!historyReady.value || loading.value) return
  if (hasMoreHistory.value) void loadHistory()
}

async function send(text: string, attachments: PickedAttachment[] = []): Promise<void> {
  if (sending.value) return
  // 离线时先把话拦住，不然要等十几秒超时才知道发不出去。
  if (!online.value) {
    toast('工作台离线，暂时不能发送')
    return
  }
  // 当前轮还在跑时，这条消息会进 DSH 队列；先记下来，受理后立刻给排队反馈。
  const queueing = running.value
  sending.value = true
  const files = attachments.slice(0, MAX_ATTACHMENTS)
  const displayText = [text, ...files.map((file) => `[文件] ${file.name}`)]
    .filter((line) => line !== '')
    .join('\n')
  // 排队消息不会立刻进时间线（要等轮到它执行才有 user 事件），
  // 先画一条本地气泡会在手机上留下一条永远不被服务端确认的“假对话”。
  // 运行中只刷排队区，让排队列表给出受理反馈。
  const optimistic: ChatItem | null = queueing
    ? null
    : { key: `local-${Date.now()}`, role: 'user', text: displayText }
  if (optimistic !== null) messages.value = [...messages.value, optimistic]
  await pinToBottom(true)
  try {
    if (draftMode.value) {
      // 草稿会话的第一条消息：先创建会话，再把消息发进去。
      const created = await createGatewaySession()
      const id = created.session?.id || created.sessionId || created.id || ''
      if (id === '') throw new Error('工作台没有返回会话 id')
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
    for (const file of files) {
      // 选图拿到的 size 可能是 0，这里只拦能确定超限的，避免误伤。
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
      const uploaded = await uploadGatewayAttachment(sessionId.value, file.name, data, file.mediaType)
      receipts.push({ name: file.name, receiptId: uploaded.receiptId })
    }
    await promptGatewaySession(sessionId.value, text, receipts)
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
    // 网关连不上时同步把输入区置灰，用户不用反复点发送试；随后自动重探。
    if (cause instanceof GatewayError && cause.statusCode === 0) {
      online.value = false
      scheduleConnectionProbe()
    }
    uni.showToast({ title: errorText(cause, '发送失败'), icon: 'none' })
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
    uni.showToast({ title: errorText(cause, '停止失败'), icon: 'none' })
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

/** 顶部项目下拉：列出当前工作台各项目的最近活跃会话，位置贴着副标题。 */
async function openProjectPicker(): Promise<void> {
  if (readOnly.value) return
  let list: Awaited<ReturnType<typeof listGatewaySessions>>
  try {
    list = await listGatewaySessions()
  } catch (cause) {
    toast(errorText(cause, '加载项目失败'))
    return
  }
  const latest = new Map<string, { name: string; sessionId: string; stamp: number }>()
  for (const item of list) {
    const cwd = (item.cwd || '').trim()
    if (cwd === '') continue
    // 运行中的会话优先，其余按最后回复/更新时间取最近一条。
    const stamp = item.running ? Number.MAX_SAFE_INTEGER : item.lastReplyAt ?? item.updatedAt ?? 0
    const known = latest.get(cwd)
    if (!known || stamp > known.stamp) {
      latest.set(cwd, { name: projectName(cwd), sessionId: item.id, stamp })
    }
  }
  const entries = Array.from(latest.entries()).sort((a, b) => b[1].stamp - a[1].stamp)
  if (entries.length === 0) {
    toast('还没有可切换的项目')
    return
  }
  projectChoices.value = entries.map(([cwd, value]) => ({ cwd, sessionId: value.sessionId }))
  projectMenuItems.value = entries.map(([cwd, value]) => ({ key: cwd, label: value.name }))
  try {
    uni.createSelectorQuery()
      .select('.cw-sub')
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
        const width = Number(info.windowWidth) || 375
        const height = Number(info.windowHeight) || 600
        const top = rect && typeof rect.bottom === 'number' && rect.bottom > 0 ? rect.bottom + 6 : (Number(info.statusBarHeight) || 0) + 44
        projectMenuTop.value = top
        projectMenuRight.value =
          rect && typeof rect.right === 'number' && rect.right > 0 ? Math.max(8, width - rect.right) : 12
        projectMenuMaxHeight.value = Math.max(180, height - top - 22)
        showProjectMenu.value = true
      })
      .exec()
  } catch {
    projectMenuTop.value = 88
    projectMenuRight.value = 12
    projectMenuMaxHeight.value = 0
    showProjectMenu.value = true
  }
}

/** 切项目：直接跳该项目最近活跃的会话，替换当前页，避免返回栈越堆越深。 */
function switchProject(cwd: string): void {
  showProjectMenu.value = false
  if (cwd === currentCwd.value) return
  const choice = projectChoices.value.find((item) => item.cwd === cwd)
  if (!choice) {
    toast('该项目还没有会话')
    return
  }
  uni.redirectTo({ url: `/pages/session/index?id=${encodeURIComponent(choice.sessionId)}` })
}

/** 新建会话：复用草稿页，第一条消息发出后才真正建会话。 */
function startNewSession(): void {
  showMoreMenu.value = false
  uni.redirectTo({ url: '/pages/session/index?draft=1' })
}

function more(): void {
  try {
    uni.createSelectorQuery()
      .select('.cw-more')
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
        const width = Number(info.windowWidth) || 375
        const height = Number(info.windowHeight) || 600
        const status = Number(info.statusBarHeight) || 0
        const top = rect && typeof rect.bottom === 'number' && rect.bottom > 0 ? rect.bottom + 6 : status + 56
        moreMenuTop.value = top
        moreMenuRight.value =
          rect && typeof rect.right === 'number' && rect.right > 0 ? Math.max(8, width - rect.right) : 12
        moreMenuMaxHeight.value = Math.max(180, height - top - 22)
        showMoreMenu.value = true
      })
      .exec()
  } catch {
    moreMenuTop.value = 96
    moreMenuRight.value = 12
    moreMenuMaxHeight.value = 0
    showMoreMenu.value = true
  }
}

/** 气泡菜单选中项：关掉气泡再执行，避免弹窗把气泡留在最上层。 */
function selectMore(key: string): void {
  showMoreMenu.value = false
  if (key === 'new') startNewSession()
  else if (key === 'rename') renameCurrentSession()
  else if (key === 'archive') archiveCurrentSession()
  else if (key === 'refresh') void refresh(true)
}

/** 重命名会话：草稿还没有会话 id，等第一条消息发出去再改。 */
function renameCurrentSession(): void {
  if (draftMode.value || sessionId.value === '') {
    toast('发送第一条消息后才能重命名')
    return
  }
  uni.showModal({
    title: '重命名会话',
    editable: true,
    content: title.value === '会话' ? '' : title.value,
    placeholderText: '输入会话标题',
    success: (result) => {
      if (!result.confirm) return
      const text = (result.content || '').trim()
      if (text === '') {
        toast('标题不能为空')
        return
      }
      void applySessionTitle(text)
    },
  })
}

async function applySessionTitle(text: string): Promise<void> {
  try {
    const result = await renameGatewaySession(sessionId.value, text)
    title.value = result.title
    toast('已重命名')
  } catch (cause) {
    toast(errorText(cause, '重命名失败'))
  }
}

/** 归档会话：和 DSH 桌面端一致，归档后从列表隐藏，聊天记录仍保留。 */
function archiveCurrentSession(): void {
  if (draftMode.value) {
    back()
    return
  }
  uni.showModal({
    title: '归档会话？',
    content: '归档后从会话列表隐藏，聊天记录仍保留在桌面端。',
    confirmText: '归档',
    success: (result) => {
      if (result.confirm) void applyArchiveSession()
    },
  })
}

async function applyArchiveSession(): Promise<void> {
  try {
    await archiveGatewaySession(sessionId.value)
    toast('已归档')
    setTimeout(back, 400)
  } catch (cause) {
    toast(errorText(cause, '归档失败'))
  }
}
</script>

<template>
  <view class="pw-screen cw-chat-screen" :style="screenHeight > 0 ? { height: `${screenHeight}px` } : {}">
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

    <view v-else class="cw-chat-body">
      <scroll-view
        class="cw-scroll"
        scroll-y
        :scroll-into-view="anchor"
        :scroll-top="scrollTopValue"
        :scroll-with-animation="scrollAnimated"
        :lower-threshold="24"
        :upper-threshold="80"
        @scroll="onScroll"
        @scrolltolower="onScrollToLower"
        @scrolltoupper="onScrollToUpper"
        @touchstart="onTouchStart"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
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
          <ChatRunPanel :run="runPanelOf(index)" :image-src="imageData" :changes="changesForRun(index)" />
          <view v-if="item.role === 'user'" :id="messageElementId(item.key)" class="cw-user-row">
            <view
              class="cw-user-bubble"
              @touchstart="startCopyPress($event, item.text)"
              @touchmove="moveCopyPress"
              @touchend="cancelCopyPress"
              @touchcancel="cancelCopyPress"
            >{{ item.text }}</view>
            <view v-if="item.imageRefs && item.imageRefs.length" class="cw-msg-images">
              <image
                v-for="ref in item.imageRefs"
                :key="ref.attachmentId"
                class="cw-msg-image"
                :src="imageData[ref.attachmentId] || ''"
                mode="widthFix"
                @tap="previewImage(ref)"
              />
            </view>
            <text v-if="item.time !== undefined" class="cw-msg-time">{{ messageTimeOf(item.time) }}</text>
          </view>
          <view v-else-if="item.role === 'assistant'" :id="messageElementId(item.key)" class="cw-assistant">
            <view
              v-if="item.text"
              class="cw-assistant-bubble"
              @touchstart="startCopyPress($event, item.text)"
              @touchmove="moveCopyPress"
              @touchend="cancelCopyPress"
              @touchcancel="cancelCopyPress"
            >
              <ChatMarkdown :text="item.text" />
            </view>
            <view v-if="item.imageRefs && item.imageRefs.length" class="cw-msg-images">
              <image
                v-for="ref in item.imageRefs"
                :key="ref.attachmentId"
                class="cw-msg-image"
                :src="imageData[ref.attachmentId] || ''"
                mode="widthFix"
                @tap="previewImage(ref)"
              />
            </view>
            <text v-if="item.time !== undefined" class="cw-msg-time">{{ messageTimeOf(item.time) }}</text>
          </view>
        </template>

        <ChatRunPanel :run="runPanelOf(messages.length)" :image-src="imageData" :changes="changesForRun(messages.length)" />

        <view v-if="liveAssistant" class="cw-assistant">
          <view class="cw-assistant-bubble">
            <ChatMarkdown :text="liveAssistant" />
            <text v-if="liveStreaming" class="cw-stream-caret">▍</text>
          </view>
        </view>

        <view v-if="showTyping" class="cw-assistant">
          <view class="cw-typing">
            <view class="cw-typing-dot" />
            <view class="cw-typing-dot" />
            <view class="cw-typing-dot" />
            <text class="cw-typing-text">正在生成</text>
          </view>
        </view>

        <view id="chat-bottom" class="cw-bottom-anchor" />
      </scroll-view>

      <view v-if="showJump" class="cw-jump-bottom" role="button" aria-label="回到最新消息" @tap="pinToBottom(true)">
        <AppIcon name="arrow-down" :size="17" :stroke-width="2.2" tone="primary" />
      </view>
    </view>

    <view v-if="attention && !loading && !error" class="cw-question-layer">
      <view class="cw-question-mask" />
      <view class="cw-question-slot">
        <ChatQuestion
          v-if="attention.kind === 'question'"
          :style="questionCardStyle"
          :questions="attention.questions"
          :busy="answering"
          @submit="submitQuestion"
        />
        <ChatApproval
          v-else
          :style="questionCardStyle"
          :attention="attention"
          :busy="answering"
          @decide="submitApproval"
        />
      </view>
    </view>

    <SessionTodoCard v-if="todos.length > 0 && !readOnly" :todos="todos" />
    <SessionQueueList
      v-if="queue.length > 0 && !readOnly"
      :items="queue"
      :running="running || sending"
      :busy-ids="queueBusy"
      @edit="editQueueItem"
      @remove="removeQueueItem"
      @steer="steerQueueItem"
    />

    <view
      v-if="foreignAttention && !readOnly"
      class="cw-foreign-attention"
      role="button"
      @tap="openForeignAttention"
    >
      <AppIcon name="alert" :size="13" :stroke-width="2" tone="orange" />
      <text>其他会话有 {{ foreignAttention.count }} 项待处理</text>
      <AppIcon name="chevron-right" :size="12" :stroke-width="2" tone="faint" />
    </view>

    <ChatComposer
      v-if="!readOnly"
      ref="composerRef"
      :running="running || sending"
      :offline="!online"
      :session-id="sessionId"
      :model="modelLabel"
      :permission="permissionLabel"
      @send="send"
      @stop="stop"
      @pick-model="openPicker('model')"
      @pick-permission="openPicker('permission')"
    />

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
  </view>
</template>

<style scoped lang="scss">
.cw-chat-screen {
  position: relative;
}

.cw-chat-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

/* 问答/授权弹层：从底部铺满内容区，卡片高度按实际可视高度限制，内部自己滚动。 */
.cw-question-layer {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  pointer-events: none;
}

.cw-question-mask {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.26);
  pointer-events: auto;
}

.cw-question-slot {
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  box-sizing: border-box;
  padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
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

/* 流式正文末尾的光标，告诉用户这段还在增长。 */
.cw-stream-caret {
  display: inline-block;
  margin-left: 2rpx;
  color: var(--primary);
  animation: cw-caret-blink 1s steps(2, start) infinite;
}

@keyframes cw-caret-blink {
  to {
    visibility: hidden;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cw-stream-caret {
    animation: none;
  }
}
</style>
