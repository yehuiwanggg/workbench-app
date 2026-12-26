import { accountStorageKey } from '@/services/token-store'
/**
 * 会话输入框草稿缓存。
 *
 * 用户在输入框里打了字（可能还带了附件），退出会话再进来要能接着写；
 * 草稿按会话 id 分开存，互不串。这里只放纯逻辑 + uni 同步存储封装：
 * 不碰 DOM、不依赖 Vue，方便单元测试。全部走同步 API，页面初始化时就能拿到。
 */

const STORAGE_PREFIX = 'workbench.composer.draft.v1:'

/** 和输入框 maxlength 保持一致：再长的文本也发不出去，没必要占存储。 */
export const MAX_DRAFT_TEXT = 8000

/** 和附件选择上限保持一致，恢复后不会超过一次能带的文件数。 */
export const MAX_DRAFT_ATTACHMENTS = 9

/** 超过一周的草稿基本是弃掉的半句话，留着只会让人下次莫名看到旧内容。 */
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface DraftAttachment {
  name: string
  size: number
  path: string
  /** Android SAF 返回的 content:// URI；H5 或本地文件没有。 */
  uri?: string
  /** 图片的 MIME；恢复草稿后仍按图片上传。 */
  mediaType?: string
}

export type ComposerDraft = {
  text: string
  attachments: DraftAttachment[]
  savedAt: number
}

function draftKey(sessionId: string): string {
  return `${accountStorageKey(STORAGE_PREFIX)}:${sessionId}`
}

/** 会话 id 为空时既没有可靠的键，也不该污染 storage，一律当成「没有草稿」。 */
function normalizeSessionId(sessionId: string | null | undefined): string {
  return typeof sessionId === 'string' ? sessionId.trim() : ''
}

/**
 * 结构校验：storage 里的东西可能来自旧版本、也可能被别处覆盖，
 * 只有 text / attachments / savedAt 都在且类型对得上才当成有效草稿。
 */
function normalizeDraft(raw: unknown): ComposerDraft | null {
  const value = typeof raw === 'string' ? parseStoredJson(raw) : raw
  if (!value || typeof value !== 'object') return null
  const record = value as { text?: unknown; attachments?: unknown; savedAt?: unknown }
  if (typeof record.text !== 'string') return null
  if (typeof record.savedAt !== 'number' || !Number.isFinite(record.savedAt)) return null
  if (!Array.isArray(record.attachments)) return null
  const attachments: DraftAttachment[] = []
  for (const item of record.attachments) {
    // 单个附件坏了（比如字段被清掉）只丢这一条，不让整条草稿作废。
    const attachment = normalizeAttachment(item)
    if (!attachment) continue
    attachments.push(attachment)
    if (attachments.length >= MAX_DRAFT_ATTACHMENTS) break
  }
  // 旧版本或手动写入的数据可能超长，读的时候也截一次，避免把超大文本灌进输入框。
  return {
    text: record.text.slice(0, MAX_DRAFT_TEXT),
    attachments,
    savedAt: record.savedAt,
  }
}

/**
 * 部分平台/历史数据里存的是 JSON 字符串而不是对象，这里再解析一次；
 * 解析不了就当损坏数据，交给上层清掉。
 */
function parseStoredJson(raw: string): unknown {
  const text = raw.trim()
  if (text === '') return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function normalizeAttachment(value: unknown): DraftAttachment | null {
  if (!value || typeof value !== 'object') return null
  const item = value as { name?: unknown; size?: unknown; path?: unknown; uri?: unknown; mediaType?: unknown }
  if (typeof item.name !== 'string' || item.name === '') return null
  // size 允许为 0：H5 有些浏览器只回 tempFilePaths，拿不到大小。
  if (typeof item.size !== 'number' || !Number.isFinite(item.size) || item.size < 0) return null
  if (typeof item.path !== 'string') return null
  const attachment: DraftAttachment = { name: item.name, size: item.size, path: item.path }
  if (typeof item.uri === 'string' && item.uri !== '') attachment.uri = item.uri
  if (typeof item.mediaType === 'string' && item.mediaType.startsWith('image/')) attachment.mediaType = item.mediaType
  return attachment
}

function deleteDraft(sessionId: string): void {
  try {
    uni.removeStorageSync(draftKey(sessionId))
  } catch {
    // 删不掉最多占一点存储，不能让清理失败把恢复流程带崩。
  }
}

/**
 * 读某个会话的草稿。
 *
 * 超过 7 天、或者既没文字也没附件的空壳草稿，一律删除并返回 null：
 * 这类数据留着只会让下次进会话出现一个莫名其妙的空输入框或过期内容。
 */
export function readDraft(sessionId: string): ComposerDraft | null {
  const id = normalizeSessionId(sessionId)
  if (id === '') return null
  let raw: unknown
  try {
    raw = uni.getStorageSync(draftKey(id))
  } catch {
    return null
  }
  const draft = normalizeDraft(raw)
  if (!draft) {
    // 结构或 JSON 已损坏，每次读都要白解析一遍，直接删掉。
    deleteDraft(id)
    return null
  }
  if (draft.text === '' && draft.attachments.length === 0) {
    deleteDraft(id)
    return null
  }
  if (Date.now() - draft.savedAt > DRAFT_TTL_MS) {
    deleteDraft(id)
    return null
  }
  return draft
}

/**
 * 写某个会话的草稿。
 *
 * 这里只做归一化后落盘：text 截到 8000 字（按 UTF-16 长度，和 textarea 的 maxlength 口径一致）、
 * 附件最多 9 个；savedAt 用调用方给的值（组件传当前时间，测试需要能造过期数据），没给就补当前时间。
 * 空内容和空 sessionId 不在这里特判：空内容由调用方走 clearDraft，读的时候也会被清掉。
 */
export function saveDraft(sessionId: string, draft: ComposerDraft): void {
  const id = normalizeSessionId(sessionId)
  if (id === '') return
  const attachments: DraftAttachment[] = []
  for (const item of draft.attachments) {
    const attachment = normalizeAttachment(item)
    if (!attachment) continue
    attachments.push(attachment)
    if (attachments.length >= MAX_DRAFT_ATTACHMENTS) break
  }
  const payload: ComposerDraft = {
    text: draft.text.length > MAX_DRAFT_TEXT ? draft.text.slice(0, MAX_DRAFT_TEXT) : draft.text,
    attachments,
    savedAt: Number.isFinite(draft.savedAt) ? draft.savedAt : Date.now(),
  }
  try {
    uni.setStorageSync(draftKey(id), payload)
  } catch {
    // 存储写满或被禁用时只影响下次恢复，不能打断用户正常发送。
  }
}

export function clearDraft(sessionId: string): void {
  const id = normalizeSessionId(sessionId)
  if (id === '') return
  deleteDraft(id)
}

/** 退出/切换账号时清掉当前账号所有会话的本地草稿（可能包含未发出的聊天内容）。 */
export function clearAccountDrafts(): void {
  try {
    const info = uni.getStorageInfoSync() as { keys?: string[] }
    const prefix = `${accountStorageKey(STORAGE_PREFIX)}:`
    for (const key of info.keys ?? []) {
      if (typeof key === 'string' && key.startsWith(prefix)) uni.removeStorageSync(key)
    }
  } catch {
    // 清理失败不影响退出登录。
  }
}
