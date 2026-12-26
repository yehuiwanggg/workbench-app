import { hasNativePushModule } from '@/utils/push'

const STORAGE_KEY = 'workbench.notify.v1'

export interface NotifySettings {
  enabled: boolean
  /** 新的提问/授权到达时提醒。 */
  pending: boolean
  /** 会话从运行中变为完成时提醒。 */
  completed: boolean
  /** 锁屏/通知栏隐藏会话标题和内容。 */
  hideContent: boolean
  /** 免打扰时段（本地通知在时段内静默）。 */
  quietEnabled: boolean
  quietStart: string
  quietEnd: string
  /** 不接收提醒的工作台 id（按设备订阅）。 */
  mutedWorkbenchIds: string[]
}

export const DEFAULT_NOTIFY_SETTINGS: NotifySettings = {
  enabled: true,
  pending: true,
  completed: true,
  hideContent: false,
  quietEnabled: false,
  quietStart: '22:00',
  quietEnd: '08:00',
  mutedWorkbenchIds: [],
}

function normalizeTime(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) return fallback
  return raw
}

function normalizeWorkbenchIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const ids: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const value = item.trim()
    if (value === '' || ids.includes(value)) continue
    ids.push(value)
    if (ids.length >= 50) break
  }
  return ids
}

export function normalizeNotifySettings(raw: unknown): NotifySettings {
  if (raw === null || typeof raw !== 'object') return { ...DEFAULT_NOTIFY_SETTINGS }
  const value = raw as Partial<NotifySettings>
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULT_NOTIFY_SETTINGS.enabled,
    pending: typeof value.pending === 'boolean' ? value.pending : DEFAULT_NOTIFY_SETTINGS.pending,
    completed: typeof value.completed === 'boolean' ? value.completed : DEFAULT_NOTIFY_SETTINGS.completed,
    hideContent: typeof value.hideContent === 'boolean' ? value.hideContent : DEFAULT_NOTIFY_SETTINGS.hideContent,
    quietEnabled: typeof value.quietEnabled === 'boolean' ? value.quietEnabled : DEFAULT_NOTIFY_SETTINGS.quietEnabled,
    quietStart: normalizeTime(value.quietStart, DEFAULT_NOTIFY_SETTINGS.quietStart),
    quietEnd: normalizeTime(value.quietEnd, DEFAULT_NOTIFY_SETTINGS.quietEnd),
    mutedWorkbenchIds: normalizeWorkbenchIds(value.mutedWorkbenchIds),
  }
}

export function isWorkbenchMuted(settings: NotifySettings, workbenchId: string | undefined): boolean {
  if (typeof workbenchId !== 'string' || workbenchId === '') return false
  return settings.mutedWorkbenchIds.includes(workbenchId)
}

/** 当前是否处于免打扰时段；开始与结束相同视为未设置。 */
export function isQuietTime(settings: NotifySettings, now = new Date()): boolean {
  if (!settings.quietEnabled) return false
  const [startHour, startMinute] = settings.quietStart.split(':').map(Number)
  const [endHour, endMinute] = settings.quietEnd.split(':').map(Number)
  const start = startHour * 60 + startMinute
  const end = endHour * 60 + endMinute
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return false
  const current = now.getHours() * 60 + now.getMinutes()
  return start < end ? current >= start && current < end : current >= start || current < end
}

export function loadNotifySettings(): NotifySettings {
  try {
    if (typeof uni === 'undefined') return { ...DEFAULT_NOTIFY_SETTINGS }
    return normalizeNotifySettings(uni.getStorageSync(STORAGE_KEY))
  } catch {
    return { ...DEFAULT_NOTIFY_SETTINGS }
  }
}

export function saveNotifySettings(next: NotifySettings): NotifySettings {
  const value = normalizeNotifySettings(next)
  try {
    if (typeof uni !== 'undefined') uni.setStorageSync(STORAGE_KEY, value)
  } catch {
    // 写失败只影响下次启动。
  }
  return value
}

interface LocalPushOptions {
  title: string
  content: string
  payload?: Record<string, unknown>
}

interface UniWithPush {
  createPushMessage?: (options: LocalPushOptions & { success?: () => void; fail?: () => void }) => void
  showToast?: (options: { title: string; icon: string }) => void
}

export interface LocalNotifyInput {
  title: string
  content: string
  sessionId?: string
  workbenchId?: string
}

/**
 * 本地通知：App 端用 createPushMessage 发系统通知；H5/旧基座退化为页内 toast。
 * 应用被系统杀进程后无法自行提醒，锁屏推送仍需要接入系统推送通道。
 */
export function notifyLocal(input: LocalNotifyInput): boolean {
  if (typeof uni === 'undefined') return false
  const settings = loadNotifySettings()
  if (!settings.enabled) return false
  if (isQuietTime(settings)) return false
  if (isWorkbenchMuted(settings, input.workbenchId)) return false
  const title = settings.hideContent ? 'Workbench' : input.title
  const content = settings.hideContent ? '有新事项需要处理' : input.content
  const api = uni as unknown as UniWithPush
  try {
    if (typeof api.createPushMessage === 'function' && hasNativePushModule()) {
      api.createPushMessage({
        title,
        content,
        ...((input.sessionId || input.workbenchId)
          ? {
              payload: {
                ...(input.sessionId ? { sessionId: input.sessionId } : {}),
                ...(input.workbenchId ? { workbenchId: input.workbenchId } : {}),
              },
            }
          : {}),
      })
      return true
    }
    if (typeof api.showToast === 'function') {
      api.showToast({ title: `${title}：${content}`, icon: 'none' })
      return true
    }
  } catch {
    // 通知权限被拒或旧基座不支持时静默失败，不影响主流程。
  }
  return false
}
