export interface PickedAttachment {
  name: string
  size: number
  path: string
  /** H5 的原生 File；App 端为空。 */
  file?: File
  /** Android SAF 返回的 content:// URI。 */
  uri?: string
}

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
/** 一次最多带几个文件；再多对桥和手机内存都不友好。 */
export const MAX_ATTACHMENTS = 9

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
          if (item.file || path !== '') files.push({ name: name || 'attachment', size, path, file: item.file })
        }
        // 个别浏览器只回 tempFilePaths，没有 tempFiles。
        if (files.length === 0) {
          for (const path of result.tempFilePaths ?? []) {
            if (path !== '') files.push({ name: nameFromPath(path), size: 0, path })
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
    const intent = new Intent('android.intent.action.GET_CONTENT')
    intent.setType('*/*')
    intent.addCategory('android.intent.category.OPENABLE')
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

/** 多选时文件在 ClipData 里，单选才是 data.getData()。 */
function collectResultUris(data: any): any[] {
  const uris: any[] = []
  try {
    const clip = typeof data?.getClipData === 'function' ? data.getClipData() : null
    if (clip && typeof clip.getItemCount === 'function') {
      const count = Math.min(Number(clip.getItemCount()) || 0, MAX_ATTACHMENTS)
      for (let index = 0; index < count; index += 1) {
        const uri = clip.getItemAt(index)?.getUri?.()
        if (uri) uris.push(uri)
      }
    }
  } catch {
    // 兼容层可能没有 ClipData，退回单选的 getData()。
  }
  if (uris.length === 0) {
    const single = typeof data?.getData === 'function' ? data.getData() : null
    if (single) uris.push(single)
  }
  return uris
}

/** 把一个 SAF URI 变成可读附件：元数据拿不到时用 URI 末段和本地路径兜底。 */
function attachmentFromUri(plusApi: any, activity: any, uri: any): PickedAttachment {
  const uriText = String(uri?.toString?.() ?? '')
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
  const name = info.name || attachmentNameFromUri(uriText)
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
  return decoded !== '' && decoded !== 'document' ? decoded : 'attachment'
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
        const OpenableColumns = plusApi.android.importClass('android.provider.OpenableColumns')
        const nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        const sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
        const dataIndex = cursor.getColumnIndex('_data')
        if (nameIndex >= 0) info.name = String(cursor.getString(nameIndex) ?? '')
        if (sizeIndex >= 0) info.size = Number(cursor.getLong(sizeIndex) ?? 0)
        if (dataIndex >= 0) info.path = String(cursor.getString(dataIndex) ?? '') || info.path
      }
    } catch {
      // 列读取失败时保留 URI 推导出来的路径。
    } finally {
      try {
        cursor.close()
      } catch {
        // 兼容层可能不支持 close。
      }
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

export async function readAttachmentBase64(attachment: PickedAttachment): Promise<string> {
  if (attachment.file) return readBrowserFile(attachment.file)
  // #ifdef APP-PLUS
  // SAF/文件管理器通常返回 content://。plus.io 在部分机型能直接解析，
  // 解析不到时再退回 _data 映射出来的本地路径，避免只认 storage 路径。
  const candidates = [attachment.uri, attachment.path].filter(
    (item, index, list): item is string => Boolean(item) && list.indexOf(item) === index,
  )
  let lastError: unknown = new Error('无法访问文件')
  for (const candidate of candidates) {
    try {
      return await readAppFile(candidate)
    } catch (error) {
      lastError = error
    }
  }
  // 部分 Android 文件提供方不允许按路径二次打开，plus.io 也解析不了 content://。
  // 此时把流复制到应用私有目录，再用 plus.io 读取，兼容 SAF 返回的云盘/文档提供方。
  if (attachment.uri?.startsWith('content://')) {
    let copied: { path: string; cleanup: () => void } | null = null
    try {
      copied = copyContentUriToLocal(attachment.uri, attachment.name)
      return await readAppFile(copied.path)
    } catch (error) {
      lastError = error
    } finally {
      copied?.cleanup()
    }
  }
  throw lastError instanceof Error ? lastError : new Error('读取文件失败')
  // #endif
  // #ifndef APP-PLUS
  if (attachment.path.startsWith('blob:')) {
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
  const baseDir = String(plusApi.io.convertLocalFileSystemURL('_doc')).replace(/^file:\/\//, '')
  const dir = new File(baseDir, 'attachments')
  dir.mkdirs()
  const safeName = name.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_') || 'attachment'
  const target = new File(dir, `${Date.now()}-${safeName}`)
  try {
    Files.copy(input, target.toPath())
  } finally {
    input.close()
  }
  return {
    path: plusApi.io.convertAbsoluteFileSystem(target.getAbsolutePath()),
    cleanup: () => {
      try {
        target.delete()
      } catch {
        // 清理失败不影响已经读到的内容。
      }
    },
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

function pathFromContentUri(uri: string): string {
  if (uri === '') return ''
  const decoded = decodeURIComponent(uri)
  const marker = '/document/'
  const index = decoded.indexOf(marker)
  if (index < 0) return ''
  const docId = decoded.slice(index + marker.length)
  if (docId.startsWith('primary:')) return `/storage/emulated/0/${docId.slice('primary:'.length)}`
  const colon = docId.indexOf(':')
  if (colon > 0) return `/storage/${docId.slice(0, colon)}/${docId.slice(colon + 1)}`
  return ''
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
