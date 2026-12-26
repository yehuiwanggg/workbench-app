import { accountStorageKey } from '@/services/token-store'

const STORAGE_PREFIX = 'workbench.outbox.v1'
const MAX_ITEMS = 20
const MAX_TEXT = 8_000

export interface OutboxItem {
  id: string
  sessionId: string
  text: string
  createdAt: number
}

export function normalizeOutbox(raw: unknown): OutboxItem[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const items: OutboxItem[] = []
  for (const value of raw) {
    if (value === null || typeof value !== 'object') continue
    const item = value as Partial<OutboxItem>
    if (typeof item.id !== 'string' || item.id === '' || seen.has(item.id)) continue
    if (typeof item.sessionId !== 'string' || item.sessionId === '') continue
    if (typeof item.text !== 'string' || item.text.trim() === '') continue
    seen.add(item.id)
    items.push({
      id: item.id,
      sessionId: item.sessionId,
      text: item.text.slice(0, MAX_TEXT),
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0,
    })
  }
  // 超过上限时保留最新消息，不能把刚入队的第 21 条静默丢掉。
  return items.slice(-MAX_ITEMS)
}

function storageKey(): string {
  return accountStorageKey(STORAGE_PREFIX)
}

export function loadOutbox(): OutboxItem[] {
  try {
    if (typeof uni === 'undefined') return []
    const raw = uni.getStorageSync(storageKey())
    if (typeof raw === 'string') return normalizeOutbox(raw.trim() === '' ? [] : JSON.parse(raw) as unknown)
    return normalizeOutbox(raw)
  } catch {
    return []
  }
}

export function saveOutbox(items: OutboxItem[]): OutboxItem[] {
  const next = normalizeOutbox(items)
  try {
    if (typeof uni !== 'undefined') uni.setStorageSync(storageKey(), JSON.stringify(next))
  } catch {
    // 存储失败只影响待发送列表能否跨启动保留。
  }
  return next
}

/** 发送失败的纯文本消息进入待发送列表；不会自动重放，必须由用户手动重试。 */
export function enqueueOutbox(sessionId: string, text: string, now = Date.now()): OutboxItem[] {
  const value = text.trim().slice(0, MAX_TEXT)
  if (sessionId === '' || value === '') return loadOutbox()
  const current = loadOutbox()
  const item: OutboxItem = {
    id: `out-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    sessionId,
    text: value,
    createdAt: now,
  }
  return saveOutbox([...current, item])
}

export function removeOutboxItem(id: string): OutboxItem[] {
  return saveOutbox(loadOutbox().filter((item) => item.id !== id))
}

export function clearOutbox(): OutboxItem[] {
  return saveOutbox([])
}
