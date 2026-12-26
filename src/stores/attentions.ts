import { computed, ref } from 'vue'
import {
  answerGatewayAttention,
  decideGatewayAttention,
  listGatewayAttentions,
  listGatewaySessions,
  setGatewayMode,
  type GatewayAnswer,
  type GatewayAttention,
} from '@/api/gateway'
import { currentBinding, type WorkbenchBinding } from '@/services/bindings'
import { useSession } from '@/stores/session'
import { errorText } from '@/services/workbench-connection'
import {
  attentionSessionLabel,
  isPendingAttention,
  orderPendingAttentions,
} from '@/utils/attention-queue'
import { loadNotifySettings, notifyLocal } from '@/services/local-notify'

const POLL_INTERVAL_MS = 1_200
/** DSH 重启会把桥模式重置回 passthrough，前台期间定期重申一次。 */
const MODE_REASSERT_MS = 15_000
const TITLE_REFRESH_MS = 30_000

const pending = ref<GatewayAttention[]>([])
const focusSessionId = ref('')
const busyId = ref('')
const foreground = ref(false)
const titles = ref<Record<string, string>>({})

let timer: ReturnType<typeof setInterval> | null = null
let polling = false
let activeBindingId = ''
let modeBinding: WorkbenchBinding | null = null
let modeAt = 0
let titlesAt = 0
let titlesLoading = false
// 待处理基线：第一次拉取只记录，不把打开应用前就存在的事项全部弹成新通知。
let seenPending: Set<string> | null = null

const ordered = computed(() => orderPendingAttentions(pending.value, focusSessionId.value))
const current = computed<GatewayAttention | null>(() => ordered.value[0] ?? null)
const pendingCount = computed(() => ordered.value.length)
const currentTitle = computed(() => {
  const item = current.value
  if (!item) return ''
  return attentionSessionLabel(item.sessionId, titles.value[item.sessionId])
})

function resetForBinding(bindingId: string): void {
  activeBindingId = bindingId
  pending.value = []
  titles.value = {}
  titlesAt = 0
  focusSessionId.value = ''
  seenPending = null
}

function notifyNewPending(items: GatewayAttention[]): void {
  const pendingItems = items.filter(isPendingAttention)
  const ids = new Set(pendingItems.map((item) => item.id))
  if (seenPending === null) {
    seenPending = ids
    return
  }
  const settings = loadNotifySettings()
  if (settings.enabled && settings.pending) {
    for (const item of pendingItems) {
      if (seenPending.has(item.id)) continue
      const label = attentionSessionLabel(item.sessionId, titles.value[item.sessionId])
      notifyLocal({
        title: item.kind === 'question' ? '需要回答' : '需要授权',
        content: `${label} · ${item.title || '有新的待处理事项'}`,
        sessionId: item.sessionId,
        workbenchId: currentBinding()?.id,
      })
    }
  }
  seenPending = ids
}

/** 归还桌面端：只在应用退后台/切工作台/退出登录时调用，不随页面切换。 */
function releaseBridgeMode(): void {
  const previous = modeBinding
  if (previous === null) return
  modeBinding = null
  modeAt = 0
  void setGatewayMode('passthrough', previous).catch(() => {
    // 网络失败时桌面端可能收不到，下一次前台/切台时还会再尝试。
  })
}

async function ensureBridgeMode(binding: WorkbenchBinding): Promise<void> {
  const fresh = modeBinding !== null
    && modeBinding.id === binding.id
    && modeBinding.deviceToken === binding.deviceToken
    && Date.now() - modeAt < MODE_REASSERT_MS
  if (fresh) return
  try {
    await setGatewayMode('bridge', binding)
    if (currentBinding()?.id !== binding.id) return
    modeBinding = binding
    modeAt = Date.now()
  } catch {
    // 网络失败留到下一轮重试，不打断当前提示。
  }
}

async function loadTitles(): Promise<void> {
  if (titlesLoading) return
  const items = ordered.value
  const missing = items.some((item) => !(item.sessionId in titles.value))
  if (!missing) return
  if (titlesAt > 0 && Date.now() - titlesAt < TITLE_REFRESH_MS) return
  titlesLoading = true
  const bindingId = activeBindingId
  try {
    const sessions = await listGatewaySessions()
    if (bindingId !== activeBindingId) return
    const next = { ...titles.value }
    for (const session of sessions) next[session.id] = session.title ?? ''
    titles.value = next
  } catch {
    // 标题拿不到不影响处理卡片，卡片退回显示短会话 id。
  } finally {
    titlesLoading = false
    titlesAt = Date.now()
  }
}

/**
 * 前台统一拉取所有会话的提问/审批：
 * - 不管当前停在会话首页、另一个会话还是个人页，都能收到；
 * - 只要应用在前台就把桥切到 bridge，避免后台会话的请求落到桌面当前未打开的会话上；
 * - 应用退后台才切回 passthrough，把处理权交还桌面。
 */
async function refresh(): Promise<void> {
  if (polling || !foreground.value) return
  const session = useSession()
  if (!session.signedIn) {
    releaseBridgeMode()
    if (activeBindingId !== '') resetForBinding('')
    pending.value = []
    return
  }
  const binding = currentBinding()
  if (!binding) {
    releaseBridgeMode()
    if (activeBindingId !== '') resetForBinding('')
    pending.value = []
    return
  }
  if (binding.id !== activeBindingId) {
    if (modeBinding !== null && modeBinding.id !== binding.id) releaseBridgeMode()
    resetForBinding(binding.id)
  }
  polling = true
  try {
    await ensureBridgeMode(binding)
    const items = await listGatewayAttentions()
    if (!foreground.value) return
    if (currentBinding()?.id !== binding.id) return
    pending.value = items
    notifyNewPending(items)
    void loadTitles()
  } catch {
    // 短暂断网/旧网关保持上一帧，下一轮继续轮询。
  } finally {
    polling = false
  }
}

function removePending(id: string): void {
  pending.value = pending.value.filter((item) => item.id !== id)
}

async function answerAttention(id: string, answers: GatewayAnswer[]): Promise<void> {
  if (busyId.value !== '') return
  busyId.value = id
  try {
    await answerGatewayAttention(id, answers)
    removePending(id)
    uni.showToast({ title: '已提交', icon: 'none' })
    void refresh()
  } catch (cause) {
    uni.showToast({ title: errorText(cause, '提交失败，请重试'), icon: 'none' })
    void refresh()
  } finally {
    busyId.value = ''
  }
}

async function decideAttention(id: string, decision: 'allow' | 'reject' | 'cancel'): Promise<void> {
  if (busyId.value !== '') return
  busyId.value = id
  try {
    await decideGatewayAttention(id, decision)
    removePending(id)
    uni.showToast({ title: decision === 'allow' ? '已允许' : '已拒绝', icon: 'none' })
    void refresh()
  } catch (cause) {
    uni.showToast({ title: errorText(cause, '提交失败，请重试'), icon: 'none' })
    void refresh()
  } finally {
    busyId.value = ''
  }
}

/** 会话详情页在前台时，优先展示这个会话的待处理项；离开后清空。 */
export function setAttentionFocus(sessionId: string): void {
  focusSessionId.value = sessionId.trim()
}

export function startAttentionCenter(): void {
  if (foreground.value) return
  foreground.value = true
  if (timer === null) {
    timer = setInterval(() => void refresh(), POLL_INTERVAL_MS)
  }
  void refresh()
}

export function stopAttentionCenter(): void {
  if (!foreground.value) return
  foreground.value = false
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
  releaseBridgeMode()
}

export function useAttentionCenter() {
  return {
    pending,
    current,
    currentTitle,
    pendingCount,
    busyId,
    focusSessionId,
    refresh,
    answer: answerAttention,
    decide: decideAttention,
    setFocus: setAttentionFocus,
  }
}
