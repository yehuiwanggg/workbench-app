export interface PickedAttachment {
  name: string
  size: number
  path: string
  /** H5 的原生 File；App 端为空。 */
  file?: File
  /** Android SAF 返回的 content:// URI。 */
  uri?: string
  /** 图片的 MIME；相册选图时带，普通文件为空。 */
  mediaType?: string
  kind?: 'image' | 'file'
}

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
/** 一次最多带几个文件；再多对桥和手机内存都不友好。 */
export const MAX_ATTACHMENTS = 9

/** 相册选图：Android 13+ 先申请媒体权限，再用 uni.chooseImage 拿本地临时文件。 */
export async function chooseImages(count: number): Promise<PickedAttachment[]> {
  const limit = Math.max(1, Math.min(MAX_ATTACHMENTS, count))
  const plusApi = (globalThis as { plus?: any }).plus
  // Android 13+ 读相册要 READ_MEDIA_IMAGES；系统弹窗不出现时选图会直接失败。
  await requestMediaPermission(plusApi)
  return new Promise((resolve, reject) => {
    uni.chooseImage({
      count: limit,
      sizeType: ['original'],
      sourceType: ['album'],
      success: (result: any) => {
        try {
          const raw = Array.isArray(result?.tempFiles) ? result.tempFiles : []
          const tempFiles: Array<{ path?: string; size?: number }> = raw.map((file: any) => ({
            path: file?.path,
            size: file?.size,
          }))
          // 部分基座只回 tempFilePaths，不带 tempFiles；只认 tempFiles 会拿到空列表。
          if (tempFiles.length === 0 && Array.isArray(result?.tempFilePaths)) {
            for (const path of result.tempFilePaths) tempFiles.push({ path: String(path), size: 0 })
          }
          const files = tempFiles
            .map((file) => {
              const path = String(file.path ?? '')
              const size = Number(file.size ?? 0)
              return {
                name: imageNameFromPath(path),
                size,
                path,
                kind: 'image' as const,
                mediaType: imageMediaTypeOf(path),
              }
            })
            .filter((file) => file.path !== '')
          resolve(files)
        } catch (error) {
          reject(new Error(pickAppErrorMessage(error)))
        }
      },
      fail: (error: any) => reject(new Error(pickErrorMessage(error?.errMsg))),
    })
  })
}

/** 主动申请相册读取权限；用户拒绝也继续打开选择器（部分系统会给临时授权）。 */
function requestMediaPermission(plusApi: any): Promise<void> {
  return new Promise((resolve) => {
    if (!plusApi?.android?.requestPermissions) {
      resolve()
      return
    }
    try {
      plusApi.android.requestPermissions(
        ['android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_EXTERNAL_STORAGE'],
        () => resolve(),
        () => resolve(),
      )
    } catch {
      resolve()
    }
  })
}

function imageMediaTypeOf(path: string): string {
  const ext = path.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  return 'image/jpeg'
}

function imageNameFromPath(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? ''
  return name !== '' ? name : `image-${Date.now()}.jpg`
}

interface ChooseFileResult {
  tempFiles?: Array<{ path?: string; name?: string; size?: number; file?: File }>
  tempFilePaths?: string[]
}

type ChooseFile = (options: {
  count: number
  type: string
  success: (result: ChooseFileResult) => void
  fail: (error: { errMsg?: string }) => void
}) => void

function pickH5Files(): Promise<PickedAttachment[]> {
  const chooseFile = (uni as unknown as { chooseFile?: ChooseFile }).chooseFile
  if (typeof chooseFile !== 'function') return Promise.reject(new Error('当前环境不支持选择文件'))
  return new Promise((resolve, reject) => {
    chooseFile({
      count: MAX_ATTACHMENTS,
      type: 'all',
      success: (result) => {
        const picked = result.tempFiles ?? []
        const files: PickedAttachment[] = []
        for (const item of picked) {
          const path = item.path ?? ''
          const name = item.name ?? nameFromPath(path)
          const size = Number(item.size ?? item.file?.size ?? 0)
          if (size > MAX_ATTACHMENT_BYTES) {
            reject(new Error(`「${name || '文件'}」超过 20 MB 上限`))
            return
          }
          // 浏览器会给出 File.type；没有时按扩展名推断，否则图片会被当成普通文件上传。
          const declared = (item.file?.type ?? '').toLowerCase()
          const mediaType = declared.startsWith('image/') ? declared : imageMediaTypeOf(name || path)
          const kind = mediaType.startsWith('image/') ? 'image' as const : 'file' as const
          if (item.file || path !== '') {
            files.push({ name: name || 'attachment', size, path, file: item.file, mediaType, kind })
          }
        }
        // 个别浏览器只回 tempFilePaths，没有 tempFiles。
        if (files.length === 0) {
          for (const path of result.tempFilePaths ?? []) {
            if (path === '') continue
            const mediaType = imageMediaTypeOf(path)
            files.push({
              name: nameFromPath(path),
              size: 0,
              path,
              mediaType,
              kind: mediaType.startsWith('image/') ? 'image' : 'file',
            })
          }
        }
        if (files.length === 0) reject(new Error('没有拿到文件'))
        else resolve(files.slice(0, MAX_ATTACHMENTS))
      },
      fail: (error) => reject(new Error(pickErrorMessage(error?.errMsg))),
    })
  })
}

function pickAppFiles(): Promise<PickedAttachment[]> {
  return new Promise((resolve, reject) => {
    const plusApi = (globalThis as { plus?: any }).plus
    if (!plusApi?.android || !plusApi?.io) {
      reject(new Error('当前环境不支持选择文件'))
      return
    }
    const activity = plusApi.android.runtimeMainActivity()
    const Intent = plusApi.android.importClass('android.content.Intent')
    const intent = new Intent('android.intent.action.OPEN_DOCUMENT')
    intent.setType('*/*')
    intent.addCategory('android.intent.category.OPENABLE')
    // 显式申请读授权：部分兼容层不会给返回的 URI 自动授权，读流时会失败。
    // 读授权 + 可持久化授权：OPEN_DOCUMENT 才有后者，读流更稳。
    intent.addFlags(65)
    // 系统文件选择器默认单选；多选要显式打开 EXTRA_ALLOW_MULTIPLE。
    intent.putExtra('android.intent.extra.ALLOW_MULTIPLE', true)
    const requestCode = 0x5742
    const previous = activity.onActivityResult
    let settled = false
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      activity.onActivityResult = previous
      callback()
    }
    activity.onActivityResult = (code: number, resultCode: number, data: any) => {
      if (code !== requestCode) {
        if (typeof previous === 'function') previous.call(activity, code, resultCode, data)
        return
      }
      if (resultCode !== -1 || !data) {
        finish(() => reject(new Error('已取消选择')))
        return
      }
      try {
        const uris = collectResultUris(data)
        if (uris.length === 0) {
          finish(() => reject(new Error('已取消选择')))
          return
        }
        const files: PickedAttachment[] = []
        let firstError: Error | null = null
        for (const uri of uris.slice(0, MAX_ATTACHMENTS)) {
          try {
            files.push(attachmentFromUri(plusApi, activity, uri))
          } catch (error) {
            // 一个文件读失败不拖累其它文件；全都失败时再把第一条错误抛出去。
            firstError ??= error instanceof Error ? error : new Error('选择文件失败')
          }
        }
        if (files.length === 0) {
          finish(() => reject(new Error(pickAppErrorMessage(firstError))))
          return
        }
        finish(() => resolve(files))
      } catch (error) {
        finish(() => reject(new Error(pickAppErrorMessage(error))))
      }
    }
    activity.startActivityForResult(intent, requestCode)
  })
}

/** plus 桥对抽象/接口实例不保证暴露方法，统一先直接调、再走 plus.android.invoke。 */
function androidCall(target: any, method: string, ...args: any[]): any {
  if (!target) return null
  try {
    if (typeof target[method] === 'function') return target[method](...args)
  } catch {
    // 落到 invoke 再试一次。
  }
  try {
    const plusApi = (globalThis as { plus?: any }).plus
    if (plusApi?.android?.invoke) return plusApi.android.invoke(target, method, ...args)
  } catch {
    // 兼容层没有这个能力，交给调用方兜底。
  }
  return null
}

/** 多选时文件在 ClipData 里，单选才是 data.getData()。 */
function collectResultUris(data: any): any[] {
  const uris: any[] = []
  const clip = androidCall(data, 'getClipData')
  const count = Math.min(Number(androidCall(clip, 'getItemCount')) || 0, MAX_ATTACHMENTS)
  for (let index = 0; index < count; index += 1) {
    const uri = androidCall(androidCall(clip, 'getItemAt', index), 'getUri')
    if (uri) uris.push(uri)
  }
  if (uris.length === 0) {
    const single = androidCall(data, 'getData')
    if (single) uris.push(single)
  }
  return uris
}

/** 把一个 SAF URI 变成可读附件：元数据拿不到时用 URI 末段和本地路径兜底。 */
/** plus 代理对象上的 toString 会被 JS 的 Object.prototype.toString 抢走，必须走 invoke。 */
function uriTextOf(uri: any): string {
  if (!uri) return ''
  const plusApi = (globalThis as { plus?: any }).plus
  try {
    const text = plusApi?.android?.invoke?.(uri, 'toString')
    if (typeof text === 'string' && text !== '' && text !== '[object Object]') return text
  } catch {
    // 退到下面直接调。
  }
  try {
    const text = typeof uri.toString === 'function' ? uri.toString() : ''
    if (typeof text === 'string' && text !== '' && text !== '[object Object]') return text
  } catch {
    // 拿不到 URI 文本时返回空串，交给调用方兜底。
  }
  return ''
}

function attachmentFromUri(plusApi: any, activity: any, uri: any): PickedAttachment {
  // plus 桥对 Uri 代理不一定暴露 toString，拿不到就 invoke 一次；URI 文本丢了
  // 就等于文件读不回来（只剩 DISPLAY_NAME，后续无法打开流）。
  const uriText = uriTextOf(uri)
  const resolver = activity.getContentResolver()
  const info = readOpenableInfo(plusApi, resolver, uri, uriText)
  let path = info.path
  if (path === '' && uriText !== '') {
    try {
      path = plusApi.io.convertLocalFileSystemURL(uriText)
    } catch {
      path = ''
    }
  }
  // 取不到 DISPLAY_NAME 时用 URI 末段兜底；卓易通等兼容层会在 query 上直接失败。
  // 有些提供方会把整个路径塞进 DISPLAY_NAME，这种也退回 URI 末段，别把路径当文件名。
  const rawName = info.name || ''
  const name = rawName !== '' && !/[/\\:]/.test(rawName) ? rawName : attachmentNameFromUri(uriText)
  // 只拿到内容 URI 时先复制到应用私有目录：发送时不再依赖提供方的读授权。
  if (uriText.startsWith('content://') && path === '') {
    try {
      const copied = copyContentUriToLocal(uriText, name)
      if (copied.path !== '') path = copied.path
    } catch {
      // 复制失败保留 URI，发送时还有一次兜底。
    }
  }
  if (path === '' && uriText === '') throw new Error('无法访问所选文件')
  if (info.size > MAX_ATTACHMENT_BYTES) throw new Error(`「${name}」超过 20 MB 上限`)
  return { name: name || 'attachment', size: info.size, path, uri: uriText }
}

/** 取不到 DISPLAY_NAME 时用 URI 末段兜底；content://document/... 的末段通常就是文件名。 */
export function attachmentNameFromUri(uri: string): string {
  const clean = uri.split('?')[0].replace(/\/+$/, '')
  const segment = clean.slice(clean.lastIndexOf('/') + 1)
  let decoded = segment
  try {
    decoded = decodeURIComponent(segment)
  } catch {
    // 非法编码保持原样。
  }
  // content://.../document/raw%3A%2Fstorage%2FDownload%2Ffile.txt 解码后是
  // raw:/storage/Download/file.txt，需要再取一次末段，否则整条路径会被当文件名。
  if (decoded.startsWith('raw:')) decoded = decoded.slice(4)
  const name = decoded.split(/[\\/]/).filter(Boolean).pop() ?? ''
  // 纯数字/ID 形态的末段不是文件名（如 document/1000000148、msf:1000000148），
  // 别把它铺到界面上。
  if (name === '' || name === 'document' || name.includes(':') || /^\d+$/.test(name)) return 'attachment'
  return name
}

/** 兼容层抛的是内部 TypeError（如 i.query is not a function），不能原样弹给用户。 */
export function pickAppErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : ''
  if (/is not a function|Cannot read|undefined is not|not a function/i.test(text)) {
    return '这个环境读取不了所选文件，换一个文件或文件管理器再试'
  }
  return text || '选择文件失败'
}

/**
 * 安全关闭原生资源（InputStream、Cursor 等）。
 * 鸿蒙卓易通等兼容层不会给抽象/接口实例暴露 close，直接调用会抛
 * `i.close is not a function`；这里再试 plus.android.invoke，仍然失败就忽略。
 * 关闭只是收尾动作，不能盖掉真正的读取结果，也不能盖掉真正的读取错误。
 */
export function closeQuietly(target: any): void {
  if (!target) return
  try {
    if (typeof target.close === 'function') {
      target.close()
      return
    }
    const plusApi = (globalThis as { plus?: any }).plus
    if (plusApi?.android?.invoke) plusApi.android.invoke(target, 'close')
  } catch {
    // 兼容层不支持关闭时忽略。
  }
}

/** 删除临时文件；同样可能是接口实例，失败不影响已读到的内容。 */
function deleteQuietly(target: any): void {
  if (!target) return
  try {
    if (typeof target.delete === 'function') {
      target.delete()
      return
    }
    const plusApi = (globalThis as { plus?: any }).plus
    if (plusApi?.android?.invoke) plusApi.android.invoke(target, 'delete')
  } catch {
    // 清理失败不影响已经读到的内容。
  }
}

/** 判断目录是否可写：true/false，取不到方法时返回 null，交给随后的写入去报错。 */
function isDirectory(target: any): boolean | null {
  try {
    return typeof target?.isDirectory === 'function' ? Boolean(target.isDirectory()) : null
  } catch {
    return null
  }
}

/**
 * 读 SAF 的 DISPLAY_NAME / SIZE / _data。
 * 鸿蒙卓易通等 Android 兼容层没有把 ContentResolver.query 暴露成可调用方法，
 * 这里先试 plus.android.invoke，再试普通调用；都失败就返回空值，让上层用 URI 兜底，
 * 不能因为取不到元数据就让整条选文件链路失败。
 */
function readOpenableInfo(
  plusApi: any,
  resolver: any,
  uri: any,
  uriText: string,
): { name: string; size: number; path: string } {
  const info = { name: '', size: 0, path: pathFromContentUri(uriText) }
  let cursor: any = null
  try {
    cursor =
      typeof plusApi.android.invoke === 'function'
        ? plusApi.android.invoke(resolver, 'query', uri, null, null, null, null)
        : resolver.query(uri, null, null, null, null)
  } catch {
    cursor = null
  }
  if (cursor) {
    try {
      if (cursor.moveToFirst()) {
        const nameIndex = cursor.getColumnIndex('_display_name')
        const sizeIndex = cursor.getColumnIndex('_size')
        const dataIndex = cursor.getColumnIndex('_data')
        if (nameIndex >= 0) info.name = String(cursor.getString(nameIndex) ?? '')
        if (sizeIndex >= 0) info.size = Number(cursor.getLong(sizeIndex) ?? 0)
        if (dataIndex >= 0) info.path = String(cursor.getString(dataIndex) ?? '') || info.path
      }
    } catch {
      // 列读取失败时保留 URI 推导出来的路径。
    } finally {
      // 兼容层不暴露 cursor.close；关闭失败不能影响已经读到的元数据。
      closeQuietly(cursor)
    }
  }
  return info
}

/** 兼容层不一定把 openInputStream 暴露成可调用方法，同样先走 invoke。 */
function openContentStream(plusApi: any, resolver: any, uriText: string): any {
  const Uri = plusApi.android.importClass('android.net.Uri')
  const uri = Uri.parse(uriText)
  try {
    return typeof plusApi.android.invoke === 'function'
      ? plusApi.android.invoke(resolver, 'openInputStream', uri)
      : resolver.openInputStream(uri)
  } catch {
    return null
  }
}

export function chooseAttachments(): Promise<PickedAttachment[]> {
  // #ifdef APP-PLUS
  return pickAppFiles()
  // #endif
  // #ifndef APP-PLUS
  return pickH5Files()
  // #endif
}

/** content://.../document/raw%3A%2Fstorage%2F... 这类 URI 能从末段还原出真实路径。 */
function pathFromContentUri(uri: string): string {
  if (uri === '') return ''
  let decoded = uri
  try {
    decoded = decodeURIComponent(uri)
  } catch {
    return ''
  }
  const marker = '/document/'
  const index = decoded.indexOf(marker)
  if (index < 0) return ''
  let docId = decoded.slice(index + marker.length)
  // DocumentsUI 会把整条路径编码进 document id（raw:/storage/...）。
  if (docId.startsWith('raw:')) docId = docId.slice(4)
  if (docId.startsWith('/')) return docId
  if (docId.startsWith('primary:')) return `/storage/emulated/0/${docId.slice('primary:'.length)}`
  const colon = docId.indexOf(':')
  if (colon > 0) {
    const volume = docId.slice(0, colon)
    const rest = docId.slice(colon + 1)
    // 只有 SD 卡/U 盘的卷 ID（如 1A2B-3C4D）才能拼成 /storage/<卷>/...；
    // msf:1000000148 这类是下载提供方的文档 id，拼出来是假路径，别猜。
    if (/^[A-Za-z0-9-]{4,}$/.test(volume)) return `/storage/${volume}/${rest}`
  }
  return ''
}

/** Android 文件选择器有时返回 raw:<绝对路径> 或 file://<路径>；转成 plus.io 能读的形式。 */
function normalizeAppPath(plusApi: any, value: string): string {
  const raw = value.trim()
  if (raw.startsWith('raw:')) return raw.slice(4)
  if (raw.startsWith('file://')) {
    try {
      return String(plusApi.io.convertLocalFileSystemURL(raw))
    } catch {
      return raw.replace(/^file:\/\//, '')
    }
  }
  return raw
}

/** 压缩相册图片，返回新的临时文件路径；环境不支持或压缩失败时返回空串。 */
function compressImageForRead(src: string): Promise<string> {
  return new Promise((resolve) => {
    const compress = (uni as unknown as { compressImage?: (options: Record<string, unknown>) => void }).compressImage
    if (typeof compress !== 'function' || src === '') {
      resolve('')
      return
    }
    try {
      compress({
        src,
        quality: 70,
        success: (result: { tempFilePath?: string }) => resolve(String(result?.tempFilePath ?? '')),
        fail: () => resolve(''),
      })
    } catch {
      resolve('')
    }
  })
}

/**
 * 上传前的附件预处理。
 *
 * 相册原图动辄十几 MB，plus.io 的 FileReader 读整张原图在部分机型会直接失败
 * （界面提示「读取文件失败」），base64 也会把请求体撑得很大。这里先把大图压成
 * 较小的 JPEG 再读：路径、名字、MIME 一起换成压缩后的，避免“内容 JPEG、标注 PNG”。
 */
export async function prepareAttachment(attachment: PickedAttachment): Promise<PickedAttachment> {
  if (attachment.kind !== 'image' || attachment.file) return attachment
  const needsCompress = attachment.size === 0 || attachment.size > 1.5 * 1024 * 1024
  if (!needsCompress) return attachment
  const compressed = await compressImageForRead(attachment.path)
  if (compressed === '' || compressed === attachment.path) return attachment
  const name = attachment.name.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg'
  return { ...attachment, path: compressed, name, mediaType: 'image/jpeg' }
}

export async function readAttachmentBase64(attachment: PickedAttachment): Promise<string> {
  if (attachment.file) return readBrowserFile(attachment.file)
  // #ifdef APP-PLUS
  // SAF/文件管理器通常返回 content://，模拟器/部分文件管理器会给 raw:<路径>。
  // plus.io 在部分机型能直接解析，解析不到时再退回 _data 映射出来的本地路径，
  // 避免只认 storage 路径。
  const plusApi = (globalThis as { plus?: any }).plus
  const candidates: string[] = []
  for (const item of [attachment.uri, attachment.path]) {
    if (!item || item.trim() === '') continue
    const normalized = normalizeAppPath(plusApi, item)
    if (normalized !== '' && !candidates.includes(normalized)) candidates.push(normalized)
    // content:// 文档的末段可能编码了真实路径，先按路径读，省掉一次复制。
    const fromUri = pathFromContentUri(item)
    if (fromUri !== '' && !candidates.includes(fromUri)) candidates.push(fromUri)
  }
  let lastError: unknown = new Error('无法访问文件')
  for (const candidate of candidates) {
    try {
      return await readAppFile(candidate)
    } catch (error) {
      // 单条候选失败不能中断：后面还有 content:// 复制兜底。
      lastError = error
    }
  }
  // 部分 Android 文件提供方不允许按路径二次打开，plus.io 也解析不了 content://。
  // 此时把流复制到应用私有目录，再用 plus.io 读取，兼容 SAF 返回的云盘/文档提供方。
  // 用 candidates 里的 content://，attachment.uri 为空时 path 也可能是内容 URI。
  const contentUri = candidates.find((item) => item.startsWith('content://'))
  if (contentUri) {
    let copied: { path: string; cleanup: () => void } | null = null
    try {
      copied = copyContentUriToLocal(contentUri, attachment.name)
      // 复制已完成时 closeQuietly 不会抛错，必须继续读这份副本；
      // 即使关闭失败也不能把已经写好的文件丢掉。
      return await readAppFile(copied.path)
    } catch (error) {
      lastError = error
    } finally {
      copied?.cleanup()
    }
  }
  // 兼容层会抛 i.xxx is not a function 这类内部错误，统一转成可读中文再交给界面。
  throw new Error(pickAppErrorMessage(lastError))
  // #endif
  // #ifndef APP-PLUS
  // 鸿蒙等无 plus 的 App 平台：uni.chooseFile 给的是本地临时路径，
  // 有 FileSystemManager 就直接读 base64，没有再退回 blob/http fetch。
  const fileSystem = (uni as { getFileSystemManager?: () => any }).getFileSystemManager?.()
  if (fileSystem && typeof fileSystem.readFile === 'function' && attachment.path !== '') {
    try {
      const data = await new Promise<string>((resolve, reject) => {
        fileSystem.readFile({
          filePath: attachment.path,
          encoding: 'base64',
          success: (result: { data?: string }) => resolve(String(result?.data ?? '')),
          fail: (error: unknown) => reject(error),
        })
      })
      if (data !== '') return data
    } catch {
      // 读不了再走下面的 blob/网络兜底。
    }
  }
  if (attachment.path.startsWith('blob:') || /^https?:\/\//i.test(attachment.path)) {
    const response = await fetch(attachment.path)
    return readBrowserFile(await response.blob())
  }
  throw new Error('无法读取文件内容')
  // #endif
}

function readBrowserFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(file)
  })
}

/**
 * Android SAF 的 content:// 流复制到应用私有目录。
 * plus.io 只保证相对路径和 file:// 本地路径可读，部分文件提供方又不给 _data，
 * 因此用原生 ContentResolver 拷一份临时文件，读完立即删除。
 */
function copyContentUriToLocal(uriText: string, name: string): { path: string; cleanup: () => void } {
  const plusApi = (globalThis as { plus?: any }).plus
  if (!plusApi?.android || !plusApi?.io) throw new Error('当前环境不支持读取文件')
  const activity = plusApi.android.runtimeMainActivity()
  const File = plusApi.android.importClass('java.io.File')
  const Files = plusApi.android.importClass('java.nio.file.Files')
  const resolver = activity.getContentResolver()
  const input = openContentStream(plusApi, resolver, uriText)
  if (!input) throw new Error('无法打开所选文件')
  // 明确成 any：跨桥对象没有 TS 类型，后面可能为空。
  let target: any = null
  try {
    const baseDir = String(plusApi.io.convertLocalFileSystemURL('_doc')).replace(/^file:\/\//, '')
    const dir = new File(baseDir, 'attachments')
    // 目录通常已存在，mkdirs 会返回 false；只有确认它不是目录时才当作失败，
    // isDirectory 取不到时（null）交给下面的 Files.copy 去报错。
    let created = false
    try {
      created = Boolean(dir.mkdirs())
    } catch {
      created = false
    }
    if (!created && isDirectory(dir) === false) {
      throw new Error('这个环境读取不了所选文件，换一个文件或文件管理器再试')
    }
    const safeName = name.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_') || 'attachment'
    target = new File(dir, `${Date.now()}-${safeName}`)
    Files.copy(input, target.toPath())
  } catch (error) {
    // 复制失败要清掉半成品，并把兼容层内部错误转成可读中文。
    deleteQuietly(target)
    throw new Error(pickAppErrorMessage(error))
  } finally {
    // 兼容层不暴露 InputStream.close；关闭失败不能盖掉复制结果或真正的错误。
    closeQuietly(input)
  }
  return {
    path: plusApi.io.convertAbsoluteFileSystem(target.getAbsolutePath()),
    cleanup: () => deleteQuietly(target),
  }
}

function readAppFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const plusApi = (globalThis as { plus?: any }).plus
    if (!plusApi?.io) {
      reject(new Error('当前环境不支持读取文件'))
      return
    }
    plusApi.io.resolveLocalFileSystemURL(
      path,
      (entry: any) => {
        entry.file(
          (file: any) => {
            const reader = new plusApi.io.FileReader()
            reader.onloadend = (event: { target?: { result?: string } }) => {
              const result = String(event.target?.result ?? '')
              const comma = result.indexOf(',')
              if (comma < 0) reject(new Error('读取文件失败'))
              else resolve(result.slice(comma + 1))
            }
            reader.onerror = () => reject(new Error('读取文件失败'))
            reader.readAsDataURL(file)
          },
          () => reject(new Error('读取文件失败')),
        )
      },
      () => reject(new Error('无法访问文件')),
    )
  })
}

function nameFromPath(path: string): string {
  const clean = path.split('?')[0] ?? ''
  const name = clean.slice(clean.lastIndexOf('/') + 1)
  return name === '' ? 'attachment' : name
}

function pickErrorMessage(message?: string): string {
  const text = message ?? '选择文件失败'
  return text.toLowerCase().includes('cancel') ? '已取消选择' : text
}
