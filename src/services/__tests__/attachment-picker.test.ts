import { beforeEach, describe, expect, it, vi } from 'vitest'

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