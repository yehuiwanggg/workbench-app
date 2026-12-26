import { computed, ref } from 'vue'
import { fetchTaskFeed, type RemoteTask, type RemoteTaskEvent } from '@/api/tasks'
import { accountStorageKey, sessionGeneration } from '@/services/token-store'
import { currentBinding } from '@/services/bindings'
import { loadNotifySettings, notifyLocal } from '@/services/local-notify'
import { useSession } from '@/stores/session'
import { collectTaskTransitions, taskStateLabel } from '@/utils/task-feed'

const POLL_MS = 5_000
const CURSOR_KEY = 'workbench.tasks.cursor.v1'

const tasks = ref<RemoteTask[]>([])
const events = ref<RemoteTaskEvent[]>([])
const loading = ref(false)
const loaded = ref(false)
const error = ref('')

let cursor = 0
let timer: ReturnType<typeof setInterval> | null = null
let polling = false
let generation = -1
let foreground = false

function readCursor(): number {
  try {
    const raw = uni.getStorageSync(accountStorageKey(CURSOR_KEY))
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0
  } catch {
    return 0
  }
}

function writeCursor(value: number): void {
  try {
    uni.setStorageSync(accountStorageKey(CURSOR_KEY), value)
  } catch {
    // 游标写失败时下次从旧游标重拉，事件按 seq 去重不会重复生效。
  }
}

function resetState(): void {
  tasks.value = []
  events.value = []
  loaded.value = false
  error.value = ''
  cursor = readCursor()
}

function syncAccount(): void {
  const next = sessionGeneration()
  if (generation !== next) {
    generation = next
    resetState()
  }
}

function notifyTransitions(previous: RemoteTask[], next: RemoteTask[]): void {
  const settings = loadNotifySettings()
  if (!settings.enabled) return
  const activeWorkbench = currentBinding()?.id ?? ''
  for (const { task, from } of collectTaskTransitions(previous, next)) {
    // 当前工作台的完成/等待由本地轮询与 attention 提醒负责，避免同一事项弹两次。
    if (task.workbenchId === activeWorkbench) continue
    const isWaiting = task.state === 'waiting_input' || task.state === 'waiting_approval'
    const isFinished = task.state === 'completed' || task.state === 'failed'
    if (isWaiting && settings.pending) {
      notifyLocal({
        title: task.state === 'waiting_input' ? '需要回答' : '需要授权',
        content: `${task.title || '任务'} · ${task.summary || taskStateLabel(task.state)}`,
        sessionId: task.sessionId,
        workbenchId: task.workbenchId,
      })
    } else if (isFinished && settings.completed && from !== task.state) {
      notifyLocal({
        title: task.state === 'failed' ? '任务执行失败' : '任务已完成',
        content: task.title || '未命名任务',
        sessionId: task.sessionId,
        workbenchId: task.workbenchId,
      })
    }
  }
}

/** 拉取任务事件流与快照：分页补齐，失败保留上一帧。 */
export async function refreshTaskFeed(): Promise<void> {
  if (polling) return
  const session = useSession()
  if (!session.signedIn) {
    if (tasks.value.length > 0 || loaded.value) resetState()
    return
  }
  syncAccount()
  polling = true
  loading.value = true
  try {
    let hasMore = true
    let guard = 0
    let previous = tasks.value
    while (hasMore && guard < 5) {
      const feed = await fetchTaskFeed({ cursor, limit: 50 })
      if (!useSession().signedIn) return
      // 服务端 tasks 是当前完整快照；重启后没有新事件时也能靠它恢复任务列表。
      const nextTasks = [...feed.tasks].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      )
      events.value = [...events.value, ...feed.events].slice(-200)
      let nextCursor = Math.max(cursor, feed.cursor)
      for (const event of feed.events) nextCursor = Math.max(nextCursor, event.seq)
      cursor = nextCursor
      writeCursor(cursor)
      // 首次加载/重启时没有旧帧，不把历史任务当成新变化来提醒。
      if (feed.events.length > 0 && previous.length > 0) notifyTransitions(previous, nextTasks)
      previous = nextTasks
      tasks.value = nextTasks
      hasMore = feed.hasMore && feed.events.length > 0
      guard += 1
    }
    error.value = ''
    loaded.value = true
  } catch (cause) {
    // 控制面未升级/离线时保留上一帧，首页继续用会话推导兜底。
    error.value = cause instanceof Error ? cause.message : '任务流暂时不可用'
  } finally {
    loading.value = false
    polling = false
  }
}

export function startTaskFeed(): void {
  if (foreground) return
  foreground = true
  if (timer === null) timer = setInterval(() => void refreshTaskFeed(), POLL_MS)
  void refreshTaskFeed()
}

export function stopTaskFeed(): void {
  foreground = false
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

/** 退出/切换账号时调用：清空内存状态，游标随账号键切换。 */
export function resetTaskFeed(): void {
  generation = sessionGeneration()
  resetState()
}

export function useTaskFeed() {
  return {
    tasks,
    events,
    loading,
    loaded,
    error,
    refresh: refreshTaskFeed,
    waitingTasks: computed(() => tasks.value.filter((task) => task.state === 'waiting_input' || task.state === 'waiting_approval')),
    activeTasks: computed(() => tasks.value.filter((task) => task.state === 'running' || task.state === 'queued' || task.state === 'pending')),
    finishedTasks: computed(() => tasks.value.filter((task) => ['completed', 'failed', 'cancelled', 'paused'].includes(task.state))),
  }
}
