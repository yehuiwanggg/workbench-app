import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 大图上传前先压缩：落点是“读取文件失败”只在大图上出现，
 * 用 plus.io 读原图在部分机型会失败，压缩后路径/MIME 要一起更新。
 */
const compressCalls: Array<{ src: string; quality?: number }> = []
let compressResult = ''

beforeEach(() => {
  compressCalls.length = 0
  compressResult = ''
  vi.stubGlobal('uni', {
    compressImage: (options: { src: string; quality?: number; success: (result: unknown) => void; fail: () => void }) => {
      compressCalls.push({ src: options.src, quality: options.quality })
      if (compressResult === '') options.fail()
      else options.success({ tempFilePath: compressResult })
    },
  })
})

describe('prepareAttachment', () => {
  it('小图原样返回，不压缩', async () => {
    const { prepareAttachment } = await import('../attachment-picker')
    const file = { name: 'a.png', size: 1024, path: '/tmp/a.png', kind: 'image' as const }
    await expect(prepareAttachment(file)).resolves.toBe(file)
    expect(compressCalls).toHaveLength(0)
  })

  it('大图压缩后换成新路径和 image/jpeg', async () => {
    const { prepareAttachment } = await import('../attachment-picker')
    compressResult = '/tmp/compressed.jpg'
    const file = { name: 'photo.png', size: 6 * 1024 * 1024, path: '/tmp/photo.png', kind: 'image' as const }
    const ready = await prepareAttachment(file)
    expect(compressCalls).toEqual([{ src: '/tmp/photo.png', quality: 70 }])
    expect(ready.path).toBe('/tmp/compressed.jpg')
    expect(ready.name).toBe('photo.jpg')
    expect(ready.mediaType).toBe('image/jpeg')
  })

  it('压缩失败时保留原文件', async () => {
    const { prepareAttachment } = await import('../attachment-picker')
    const file = { name: 'photo.png', size: 6 * 1024 * 1024, path: '/tmp/photo.png', kind: 'image' as const }
    await expect(prepareAttachment(file)).resolves.toBe(file)
  })

  it('H5 的原生 File 和普通文件不压缩', async () => {
    const { prepareAttachment } = await import('../attachment-picker')
    const browserFile = { name: 'a.png', size: 6 * 1024 * 1024, path: '', kind: 'image' as const, file: {} as File }
    await expect(prepareAttachment(browserFile)).resolves.toBe(browserFile)
    const doc = { name: 'a.pdf', size: 6 * 1024 * 1024, path: '/tmp/a.pdf', kind: 'file' as const }
    await expect(prepareAttachment(doc)).resolves.toBe(doc)
    expect(compressCalls).toHaveLength(0)
  })
})
afterEach(() => vi.unstubAllGlobals())

// 模拟只在 onActivityResult 内有效的 Uri、不可访问的 _data 和没有直接方法的代理。
function androidPicker(size = 3, actual = 3, missingCopyResult = false) {
  const uri = {}
  let granted = false
  const deleted = vi.fn()
  const open = vi.fn((source) => granted && source === uri ? { close: vi.fn() } : null)
  const cursor = {}
  const resolver = { query: () => cursor, openInputStream: open, getType: () => 'application/pdf' }
  const cache = { getAbsolutePath: () => '/private/cache' }
  const activity = {
    getCacheDir: () => cache,
    getContentResolver: () => resolver,
    onActivityResult: (_code: number, _result: number, _data: unknown) => {},
    startActivityForResult(_intent: object, request: number) {
      granted = true
      this.onActivityResult(request, -1, { getData: () => uri })
      granted = false
    },
  }
  let written = 0
  class LocalFile {
    static createTempFile() { return new LocalFile() }
    getAbsolutePath() { return '/private/cache/wb-attach-123.pdf' }
    length() { return written }
    delete() { deleted() }
  }
  const classes: Record<string, unknown> = {
    'android.content.Intent': class { setType() {} addCategory() {} addFlags() {} putExtra() {} },
    'java.io.File': LocalFile,
    'java.io.FileOutputStream': class {
      getChannel() { return { transferFrom: (_src: unknown, start: number) => start ? 0 : (written = actual) } }
      close() {}
    },
    'java.io.FileInputStream': class {
      getChannel() { return { size: () => actual, transferTo: () => actual } }
      close() {}
    },
    'java.io.ByteArrayOutputStream': class { toString() { return 'YWJj' } },
    'android.util.Base64OutputStream': class { close() {} },
    'java.nio.channels.Channels': { newChannel: (value: unknown) => value },
  }
  const resolveLocalFileSystemURL = vi.fn(() => { throw new Error('不可访问') })
  vi.stubGlobal('plus', {
    io: { resolveLocalFileSystemURL },
    android: {
      runtimeMainActivity: () => activity,
      importClass: (name: string) => classes[name],
      invoke(target: any, method: string, ...args: any[]) {
        if (missingCopyResult && target === 'android.os.FileUtils' && method === 'copy') {
          written = actual
          return null
        }
        if (target === uri) return 'content://provider/document/123'
        if (target === cursor) {
          if (method === 'moveToFirst') return true
          if (method === 'getColumnIndex') return ['_display_name', '_size', '_data'].indexOf(args[0])
          if (method === 'getString') return args[0] === 0 ? '项目.pdf' : '/inaccessible/path'
          if (method === 'getLong') return size
          return
        }
        return target[method](...args)
      },
    },
  })
  return { open, deleted, resolveLocalFileSystemURL }
}

describe('Android 文件选择和发送', () => {
  it('选择时复制原始 Uri，授权失效后从缓存读取，删除只清理副本', async () => {
    const { chooseAttachments, readAttachmentBase64, releaseAttachment } = await import('../attachment-picker')
    const mock = androidPicker()
    const [file] = await chooseAttachments()
    expect(file).toMatchObject({ path: 'file:///private/cache/wb-attach-123.pdf', kind: 'file', name: '项目.pdf' })
    await expect(readAttachmentBase64(file!)).resolves.toBe('YWJj')
    expect(mock.open).toHaveBeenCalledOnce()
    expect(mock.resolveLocalFileSystemURL).not.toHaveBeenCalled()
    releaseAttachment({ ...file!, path: 'file:///private/cache/source.pdf' })
    expect(mock.deleted).not.toHaveBeenCalled()
    releaseAttachment(file!)
    expect(mock.deleted).toHaveBeenCalledOnce()
  })

  it('桥接未返回复制字节数时校验实际落盘长度', async () => {
    const { chooseAttachments } = await import('../attachment-picker')
    androidPicker(3, 3, true)
    await expect(chooseAttachments()).resolves.toMatchObject([{ size: 3, path: 'file:///private/cache/wb-attach-123.pdf' }])
    androidPicker(10, 3, true)
    await expect(chooseAttachments()).rejects.toThrow('复制不完整')
  })

  it('复制不完整时删除半成品并拒绝发送', async () => {
    const { chooseAttachments } = await import('../attachment-picker')
    const mock = androidPicker(10, 3)
    await expect(chooseAttachments()).rejects.toThrow('复制不完整')
    expect(mock.deleted).toHaveBeenCalledOnce()
  })

  it('提供方不报告大小时按实际字节限制', async () => {
    const { chooseAttachments, MAX_ATTACHMENT_BYTES } = await import('../attachment-picker')
    androidPicker(0, MAX_ATTACHMENT_BYTES + 1)
    await expect(chooseAttachments()).rejects.toThrow('20 MB')
  })

  it('原生编码不可用时读取 FileReader 实例上的结果', async () => {
    const { readAttachmentBase64 } = await import('../attachment-picker')
    vi.stubGlobal('plus', { io: {
      resolveLocalFileSystemURL: (_path: string, ok: Function) => ok({ file: (done: Function) => done({}) }),
      FileReader: class {
        result = 'data:application/pdf;base64,YWJj'
        onloadend = () => {}
        readAsDataURL() { this.onloadend() }
      },
    } })
    await expect(readAttachmentBase64({ name: 'a.pdf', path: '_doc/a.pdf', size: 3 })).resolves.toBe('YWJj')
  })
})
