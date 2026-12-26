import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseAttachments, chooseCameraPhoto, chooseImages, MAX_ATTACHMENT_BYTES, readAttachmentBase64, releaseAttachment } from '../attachment-picker'

const bridge = vi.hoisted(() => ({
  pickFiles: vi.fn(), readPart: vi.fn(), removeFile: vi.fn(), capturePhoto: vi.fn(),
}))
vi.mock('@/uni_modules/wb-attachments', () => bridge)

const file = { name: '项目.pdf', size: 3, path: 'file:///private/cache/wb-import-123.pdf' }
function select(...items: unknown[]) {
  bridge.pickFiles.mockImplementation((_images, _limit, done) => done(JSON.stringify(items), ''))
}

beforeEach(() => {
  vi.resetAllMocks()
  select(file)
})

describe('原生附件导入', () => {
  it('拍照返回的私有缓存图片按图片附件处理', async () => {
    bridge.capturePhoto.mockImplementation((done) => done(JSON.stringify([
      { name: 'camera-1.jpg', size: 3, path: 'file:///private/cache/wb-import-camera-1.jpg', mediaType: 'image/jpeg' },
    ]), ''))
    const [item] = await chooseCameraPhoto()
    expect(item).toMatchObject({ name: 'camera-1.jpg', kind: 'image', mediaType: 'image/jpeg' })
    expect(bridge.capturePhoto).toHaveBeenCalledTimes(1)
  })

  it('普通文档不当作图片，只在移除时清理私有副本', async () => {
    const [item] = await chooseAttachments(2)
    expect(bridge.pickFiles).toHaveBeenCalledWith(false, 2, expect.any(Function))
    expect(item).toMatchObject({ ...file, kind: 'file', mediaType: undefined })
    expect(bridge.removeFile).not.toHaveBeenCalled()
    releaseAttachment(item)
    expect(bridge.removeFile).toHaveBeenCalledWith(file.path)
  })

  it('使用图片选择器，按文件名识别鸿蒙图片', async () => {
    select({ ...file, name: '截屏.PNG' })
    expect(await chooseImages(20)).toMatchObject([{ kind: 'image', mediaType: 'image/png' }])
    expect(bridge.pickFiles).toHaveBeenCalledWith(true, 9, expect.any(Function))
  })

  it('保留原生返回的图片类型', async () => {
    select({ ...file, name: 'photo', mediaType: 'image/webp' })
    expect(await chooseAttachments()).toMatchObject([{ kind: 'image', mediaType: 'image/webp' }])
  })

  it.each(['content://provider/doc/1', '/inaccessible/path', 'file:///sdcard/source.pdf'])('拒绝未导入路径 %s', async path => {
    select({ ...file, path })
    await expect(chooseAttachments()).rejects.toThrow('未保存')
    await expect(readAttachmentBase64({ ...file, path })).rejects.toThrow('重新选择')
    expect(bridge.readPart).not.toHaveBeenCalled()
    expect(bridge.removeFile).not.toHaveBeenCalled()
  })

  it.each([0, -1, MAX_ATTACHMENT_BYTES + 1])('拒绝非法大小 %i 并清理整批', async size => {
    select(file, { ...file, path: 'file:///cache/wb-import-124.jpg', size })
    await expect(chooseAttachments()).rejects.toThrow()
    expect(bridge.removeFile).toHaveBeenCalledTimes(2)
  })

  it('复制失败时保留原生错误，禁止返回虚假附件', async () => {
    bridge.pickFiles.mockImplementation((_images, _limit, done) => done('', '文件未授权'))
    await expect(chooseAttachments()).rejects.toThrow('文件未授权')
  })

  it.each([1, 2, 3, 393216, 393217, 786434])('读取 %i 字节的内容与直接编码一致', async size => {
    const bytes = new Uint8Array(size)
    for (let i = 0; i < size; i++) bytes[i] = i % 251
    const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('')
    bridge.readPart.mockImplementation((_path, offset, length, done) =>
      done(btoa(binary.slice(offset, offset + length)), ''))
    expect(await readAttachmentBase64({ ...file, size })).toBe(btoa(binary))
    expect(bridge.readPart).toHaveBeenCalledTimes(Math.ceil(size / 393216))
  })

  it.each(['', 'YQ==', 'YW!j', 'YWJjYWJj'])('拒绝异常分段 %s 且保留附件以供重试', async data => {
    bridge.readPart.mockImplementation((_path, _start, _length, done) => done(data, ''))
    await expect(readAttachmentBase64(file)).rejects.toThrow('不完整')
    expect(bridge.removeFile).not.toHaveBeenCalled()
  })
})
