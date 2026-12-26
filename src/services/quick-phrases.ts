const STORAGE_KEY = 'workbench.quick-phrases.v1'

export const MAX_QUICK_PHRASES = 12
export const MAX_QUICK_PHRASE_LENGTH = 120

export const DEFAULT_QUICK_PHRASES: string[] = [
  '继续',
  '先停一下',
  '总结一下当前进度',
  '跑一下测试',
  '帮我检查一下改动',
]

/** 去重、去空、限长限数量；空列表回退到内置常用语，保证面板不会变成空白。 */
export function normalizeQuickPhrases(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_QUICK_PHRASES]
  const seen = new Set<string>()
  const items: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const text = value.trim().slice(0, MAX_QUICK_PHRASE_LENGTH)
    if (text === '' || seen.has(text)) continue
    seen.add(text)
    items.push(text)
    if (items.length >= MAX_QUICK_PHRASES) break
  }
  return items.length > 0 ? items : [...DEFAULT_QUICK_PHRASES]
}

export function loadQuickPhrases(): string[] {
  try {
    if (typeof uni === 'undefined') return [...DEFAULT_QUICK_PHRASES]
    const stored = uni.getStorageSync(STORAGE_KEY)
    if (!Array.isArray(stored)) return [...DEFAULT_QUICK_PHRASES]
    return normalizeQuickPhrases(stored)
  } catch {
    return [...DEFAULT_QUICK_PHRASES]
  }
}

export function saveQuickPhrases(list: string[]): string[] {
  const next = normalizeQuickPhrases(list)
  try {
    if (typeof uni !== 'undefined') uni.setStorageSync(STORAGE_KEY, next)
  } catch {
    // 写失败只影响下次启动，当前面板仍使用内存里的列表。
  }
  return next
}

/** 引用一段消息作为输入前缀；最多保留 6 行，避免长回复把输入框塞满。 */
export function quoteDraft(text: string, maxLines = 6): string {
  const lines = text.replace(/\r\n/g, '\n').trim().split('\n').slice(0, maxLines)
  return lines.map((line) => `> ${line.trim()}`).join('\n')
}
