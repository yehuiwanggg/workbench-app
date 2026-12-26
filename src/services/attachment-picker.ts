export interface PickedAttachment {
  name: string
  size: number
  path: string
  /** H5 的原生 File；App 端为空。 */
  file?: File
  /** 图片的 MIME；相册选图时带，普通文件为空。 */
  mediaType?: string
  kind?: 'image' | 'file'
}

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
/** 一次最多带几个文件；再多对桥和手机内存都不友好。 */
export const MAX_ATTACHMENTS = 9

function imageMediaTypeOf(path: string): string {
  const ext = path.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  return ''
}

// #ifdef APP
import { capturePhoto, pickFiles, readPart, removeFile } from '@/uni_modules/wb-attachments'
// #endif
// #ifdef H5
import { pickBrowser, readBrowser } from './attachment-browser'
// #endif

// 每段 384 KiB，按 3 字节对齐，拼接后仍是工作台现有的单个 Base64 字符串。
const PART = 384 * 1024
type Complete = (value: string, error: string) => void

function nativeCall(start: (done: Complete) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    start((value, error) => error ? reject(new Error(error)) : resolve(value))
  })
}

function isImported(path: string): boolean {
  return /^file:\/\/.*\/wb-import-[\w-]+\.[a-z0-9]{1,12}$/i.test(path)
}

function validateSize(size: number) {
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('附件为空或大小无效，请重选')
  if (size > MAX_ATTACHMENT_BYTES) throw new Error('文件超过 20 MB 上限')
}

async function choose(images: boolean, count: number): Promise<PickedAttachment[]> {
  const limit = Math.min(MAX_ATTACHMENTS, Math.max(1, Math.floor(count)))
  return normalize(await select(images, limit), images, limit)
}

async function select(images: boolean, limit: number): Promise<PickedAttachment[]> {
  // #ifdef APP
  const raw = await nativeCall(done => pickFiles(images, limit, done))
  const items = JSON.parse(raw)
  if (!Array.isArray(items)) throw new Error('附件导入结果异常')
  return items
  // #endif
  // #ifdef H5
  return pickBrowser(images, limit)
  // #endif
}

function normalize(items: PickedAttachment[], images: boolean, limit: number) {
  try {
    if (!items.length) throw new Error('已取消选择')
    if (items.length > limit) throw new Error('附件数量超过上限')
    for (const item of items) {
      validateSize(item.size)
      // #ifdef APP
      if (!isImported(item.path)) throw new Error('附件未保存到应用缓存，请重选')
      // #endif
      const declared = item.mediaType?.toLowerCase() || ''
      const type = declared.startsWith('image/') ? declared : imageMediaTypeOf(item.name)
      item.mediaType = type || (images ? 'image/jpeg' : undefined)
      item.kind = item.mediaType ? 'image' : 'file'
    }
    return items
  } catch (error) {
    items.forEach(releaseAttachment)
    throw error
  }
}

export function chooseAttachments(count = MAX_ATTACHMENTS) {
  return choose(false, count)
}

export function chooseImages(count: number) {
  return choose(true, count)
}

/** 调系统相机拍一张照片作为图片附件；H5 退回普通选图。 */
export async function chooseCameraPhoto(): Promise<PickedAttachment[]> {
  // #ifdef APP
  const raw = await nativeCall(done => capturePhoto(done))
  const items = JSON.parse(raw)
  if (!Array.isArray(items)) throw new Error('拍照结果异常')
  return normalize(items, true, 1)
  // #endif
  // #ifdef H5
  return choose(true, 1)
  // #endif
}

export function releaseAttachment(item: PickedAttachment) {
  // #ifdef APP
  if (isImported(item?.path)) {
    try { removeFile(item.path) } catch { /* 系统可回收缓存，清理失败不影响发送 */ }
  }
  // #endif
}

export async function readAttachmentBase64(item: PickedAttachment): Promise<string> {
  // #ifdef APP
  if (!isImported(item.path)) throw new Error('旧版附件需重新选择')
  validateSize(item.size)
  const parts: string[] = []
  for (let offset = 0; offset < item.size; offset += PART) {
    const length = Math.min(item.size - offset, PART)
    const data = await nativeCall(done => readPart(item.path, offset, length, done))
    const padding = (3 - length % 3) % 3
    if (!data || data.length !== Math.ceil(length / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.indexOf('=') !== (padding ? data.length - padding : -1)) {
      throw new Error('附件读取不完整，请重新选择')
    }
    parts.push(data)
  }
  return parts.join('')
  // #endif
  // #ifdef H5
  return readBrowser(item, MAX_ATTACHMENT_BYTES)
  // #endif
}
