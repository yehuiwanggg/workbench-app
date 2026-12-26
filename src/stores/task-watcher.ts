import { listGatewaySessions } from '@/api/gateway'
import { loadNotifySettings, notifyLocal } from '@/services/local-notify'
import { currentBinding } from '@/services/bindings'

const POLL_MS = 8_000

interface WatchedSession {
  running: boolean
  stamp: number
}

let timer: ReturnType<typeof setInterval> | null = null
let polling = false
let foreground = false
let previous: Map<string, WatchedSession> | null = null

async function refresh(): Promise<void> {
  if (polling || !foreground) return
  polling = true
  try {
    const sessions = await listGatewaySessions()
    const next = new Map<string, WatchedSession>()
    for (const session of sessions) {
      next.set(session.id, {
        running: session.running,
        stamp: session.lastReplyAt ?? session.updatedAt ?? 0,
      })
    }
    if (previous !== null) {
      const settings = loadNotifySettings()
      if (settings.enabled && settings.completed) {
        for (const session of sessions) {
          const before = previous.get(session.id)
          // 第一次看到的新会话不提醒；只有「运行中 → 已完成且最后回复时间前进」才提醒。
          if (!before || !before.running || session.running) continue
          const stamp = session.lastReplyAt ?? session.updatedAt ?? 0
          if (stamp <= before.stamp) continue
          notifyLocal({
            title: '会话已完成',
            content: session.title || '未命名会话',
            sessionId: session.id,
            workbenchId: currentBinding()?.id,
          })
        }
      }
    }
    previous = next
  } catch {
    // 网络失败保持上一帧，下一轮继续。
  } finally {
    polling = false
  }
}

/** 应用在前台时轮询会话运行态，发现一轮刚结束就发本地通知。 */
export function startTaskWatcher(): void {
  if (foreground) return
  foreground = true
  if (timer === null) timer = setInterval(() => void refresh(), POLL_MS)
  void refresh()
}

export function stopTaskWatcher(): void {
  foreground = false
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

/** 切换账号/工作台后清掉基线，避免把旧工作台的完成状态当成新提醒。 */
export function resetTaskWatcher(): void {
  previous = null
}
