import { ref, watch, type Ref } from 'vue'
import {
  getGatewayGoal,
  getGatewaySessionState,
  listGatewayTodos,
  updateGatewayQueueItem,
  GatewayError,
  type GatewayGoal,
  type GatewayTodo,
} from '@/api/gateway'
import type { QueueRow } from '@/components/chat/queue-types'
import { errorText } from '@/services/workbench-connection'

interface SessionQueueOptions {
  sessionId: Ref<string>
  running: Ref<boolean>
  sending: Ref<boolean>
  toast: (title: string) => void
  refreshSubagents: () => Promise<void>
  scrollToBottom: () => void
  /** 插队成功后的回调：页面把这条消息立刻补进时间线，用户能看到“确实发出去了”。 */
  onSteered?: (item: QueueRow) => void
}

/**
 * 会话目标、待办与排队消息：有可见目标或其他活动时继续轮询，空闲时停表。
 * 队列操作失败时保住输入，由页面提示用户。
 */
export function useSessionQueue(options: SessionQueueOptions) {
  const { sessionId, running, sending } = options
  const todos = ref<GatewayTodo[]>([])
  const goal = ref<GatewayGoal | null>(null)
  const queue = ref<QueueRow[]>([])
  // 每条排队消息操作期间的忙标记：按钮立即置灰并拦住重复点击，避免「没反应→多点几次」。
  const queueBusy = ref<string[]>([])
  let todoPolling = false
  let goalPolling = false
  let queuePolling = false
  let todoStopped = false
  let todoTimer: ReturnType<typeof setTimeout> | null = null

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

  /**
   * 进行中的目标：和任务一起轮询。老版本插件没有这个路由时当作没有目标，
   * 不能让目标接口拖垮任务卡片和聊天。
   */
  async function refreshGoal(): Promise<void> {
    if (goalPolling || sessionId.value === '') return
    goalPolling = true
    try {
      const next = await getGatewayGoal(sessionId.value, 8_000)
      // 网关仍可返回已完成或已受阻的记录：这两种是终态，不再常驻输入框上方。
      goal.value = next?.phase === 'complete' || next?.phase === 'blocked' ? null : next
    } catch {
      goal.value = null
    } finally {
      goalPolling = false
    }
  }

  async function refreshQueue(): Promise<void> {
    if (queuePolling || sessionId.value === '') return
    queuePolling = true
    try {
      const state = await getGatewaySessionState(sessionId.value, 8_000)
      if (Array.isArray(state.queue)) {
        const rows = state.queue
          .filter((item) => item && typeof item.id === 'string' && item.id !== '')
          .map((item) => ({
            id: String(item.id),
            placement: String(item.placement ?? 'queued'),
            content: Array.isArray(item.content) ? item.content : [],
          }))
          // DSH 的 state.queue 同时包含 nextTurn（queued）和 nextStep（steering / context）。
          // 插队后的消息已经进入当前步骤，上下文注入属于内部数据，都不该再显示成排队消息；
          // 否则插队成功的消息会在会话里出现一次、列表里又挂着，重复点插队还会报「已结束」。
          .filter((item) => item.placement === 'queued')
        queue.value = Array.from(new Map(rows.map((row) => [row.id, row])).values())
      }
    } catch {
      // 队列接口失败不影响聊天，下一轮再试。
    } finally {
      queuePolling = false
    }
  }

  /** 会话真的在动：运行中、发送中或还有排队消息。 */
  function isActive(): boolean {
    return running.value || sending.value || queue.value.length > 0
  }

  /**
   * 已完成的任务清单会一直留在 todos 里，不能拿 `todos.length > 0` 当常驻轮询条件，
   * 否则空闲会话也会每 2.5 秒打三个接口。
   * 空闲但还有未完成目标时，只慢速（10 秒）对一次目标，确认桌面端是否已把它结束。
   */
  function shouldKeepPolling(): boolean {
    return !todoStopped && (isActive() || goal.value !== null)
  }

  function nextPollDelay(): number {
    return isActive() ? 2_500 : 8_000
  }

  function scheduleTodoPolling(delay = nextPollDelay()): void {
    if (todoStopped || todoTimer !== null) return
    if (!shouldKeepPolling()) return
    todoTimer = setTimeout(async () => {
      todoTimer = null
      if (todoStopped) return
      if (isActive()) {
        await Promise.all([refreshTodos(), refreshGoal(), refreshQueue()])
      } else {
        // 空闲时只对目标，不连带任务清单和队列两个接口一起打。
        await refreshGoal()
      }
      if (running.value) void options.refreshSubagents()
      if (shouldKeepPolling()) scheduleTodoPolling(nextPollDelay())
    }, delay)
  }

  function startTodoPolling(): void {
    todoStopped = false
    // 先拿到第一轮结果再决定要不要继续轮询：空闲会话只有目标/队列真的存在时才排下一次。
    void (async () => {
      await Promise.all([refreshTodos(), refreshGoal(), refreshQueue()])
      if (!todoStopped) scheduleTodoPolling()
    })()
  }

  function stopTodoPolling(): void {
    todoStopped = true
    if (todoTimer !== null) {
      clearTimeout(todoTimer)
      todoTimer = null
    }
  }

  watch(running, (value, previous) => {
    if (value) startTodoPolling()
    else if (previous) {
      // 轮次结束：最后对一次待办/目标/队列；空闲且没有活动目标时轮询会自行停表。
      void Promise.all([refreshTodos(), refreshGoal(), refreshQueue()])
    }
  })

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
      options.toast('已修改')
      await refreshQueue()
    } catch (cause) {
      options.toast(errorText(cause, '修改排队消息失败'))
    } finally {
      setQueueBusy(item.id, false)
    }
  }

  async function removeQueueItem(item: QueueRow): Promise<void> {
    if (queueItemBusy(item.id)) return
    setQueueBusy(item.id, true)
    try {
      await updateGatewayQueueItem(sessionId.value, item.id, { action: 'remove' })
      options.toast('已删除')
      await refreshQueue()
    } catch (cause) {
      options.toast(errorText(cause, '删除排队消息失败'))
    } finally {
      setQueueBusy(item.id, false)
    }
  }

  async function steerQueueItem(item: QueueRow): Promise<void> {
    if (queueItemBusy(item.id)) return
    setQueueBusy(item.id, true)
    try {
      await updateGatewayQueueItem(sessionId.value, item.id, { action: 'steer' })
      options.toast('已插队')
      // 先本地移除再刷新：服务端快照可能落后一拍，不能让这一行在插队后继续挂着。
      queue.value = queue.value.filter((row) => row.id !== item.id)
      // 先补进时间线再刷新：steer 只是把消息注进当前轮，时间线不一定立刻回显，
      // 只弹 toast 会让人以为“点了没发出去”。
      options.onSteered?.(item)
      await refreshQueue()
      options.scrollToBottom()
    } catch (cause) {
      // 当前轮已经结束（或刚好结束）时 DSH 会拒绝 steer；排队消息本来就会按顺序执行，不用报成错误。
      const unavailable = cause instanceof GatewayError
        && (cause.code === 'session/steer-unavailable' || /steer/i.test(cause.message))
      if (unavailable) {
        options.toast('当前轮已不接受插队，消息会按顺序执行')
        // 状态可能已从排队变成执行中或已被消费，刷新一次让列表和会话一致。
        await refreshQueue()
        return
      }
      options.toast(errorText(cause, '插队失败'))
    } finally {
      setQueueBusy(item.id, false)
    }
  }

  return {
    todos,
    goal,
    queue,
    queueBusy,
    refreshTodos,
    refreshGoal,
    refreshQueue,
    startTodoPolling,
    stopTodoPolling,
    queueItemBusy,
    editQueueItem,
    removeQueueItem,
    steerQueueItem,
  }
}
