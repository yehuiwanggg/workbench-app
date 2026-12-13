import { computed, nextTick, ref, watch, type Ref } from 'vue'
import {
  answerGatewayAttention,
  decideGatewayAttention,
  listGatewayAttentions,
  setGatewayMode,
  type GatewayAnswer,
  type GatewayAttention,
} from '@/api/gateway'
import { errorText } from '@/services/workbench-connection'

interface SessionAttentionOptions {
  sessionId: Ref<string>
  toast: (title: string) => void
  refresh: (force?: boolean) => Promise<void>
  startPolling: () => void
  /** 回答/审批后给轮询一个宽限窗口，避免 Agent 还没开跑就停表。 */
  keepPolling: () => void
  syncSessionMeta: () => Promise<void>
}

/**
 * 手机接管提问/审批：轮询桥的 attention 队列，展示当前会话卡片，
 * 其他会话的待处理项只给入口；离开页面时关闭轮询和 bridge 模式。
 */
export function useSessionAttention(options: SessionAttentionOptions) {
  const { sessionId } = options
  const attention = ref<GatewayAttention | null>(null)
  // 其他会话的待处理项：当前页不渲染，但必须给入口，否则 15 秒后会被桥自动取消。
  const foreignAttention = ref<{ sessionId: string; count: number } | null>(null)
  const answering = ref(false)
  // 自由窗口/分屏下 vh 不可靠：弹层出现时量一次实际可视高度，卡片按 px 限制并在内部滚动。
  const questionMaxHeight = ref(0)
  const questionCardStyle = computed(() =>
    questionMaxHeight.value > 0 ? { maxHeight: `${questionMaxHeight.value}px` } : {},
  )
  let attentionPolling = false
  let attentionTimer: ReturnType<typeof setInterval> | null = null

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
      void options.syncSessionMeta()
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

  /** 其他会话有等待确认的提问/审批：跳到那个会话再展示卡片。 */
  function openForeignAttention(): void {
    const target = foreignAttention.value
    if (!target) return
    uni.redirectTo({ url: `/pages/session/index?id=${encodeURIComponent(target.sessionId)}` })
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
      options.toast('已提交')
      // 回答后 Agent 会立刻开始下一轮；先启动轮询并给 running 一个宽限窗口，回复才能自动出现。
      options.keepPolling()
      options.startPolling()
      void refreshAttentions()
      void options.refresh(true)
    } catch (cause) {
      attention.value = current
      options.toast(errorText(cause, '提交失败，请重试'))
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
      options.toast(decision === 'allow' ? '已允许' : '已拒绝')
      options.keepPolling()
      options.startPolling()
      void refreshAttentions()
      void options.refresh(true)
    } catch (cause) {
      attention.value = current
      options.toast(errorText(cause, '提交失败，请重试'))
    } finally {
      answering.value = false
    }
  }

  return {
    attention,
    foreignAttention,
    answering,
    questionMaxHeight,
    questionCardStyle,
    measureQuestionCard,
    refreshAttentions,
    startAttentionPolling,
    stopAttentionPolling,
    openForeignAttention,
    activateAttentionBridge,
    submitQuestion,
    submitApproval,
  }
}