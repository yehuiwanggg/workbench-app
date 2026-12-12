import { afterEach, describe, expect, it } from 'vitest'
import { attachmentNameFromUri, closeQuietly, pickAppErrorMessage } from '@/services/attachment-picker'

describe('附件选择兜底', () => {
  it('取不到 DISPLAY_NAME 时用 URI 末段当文件名', () => {
    expect(attachmentNameFromUri('content://downloads/all_downloads/12/report.pdf')).toBe('report.pdf')
    expect(attachmentNameFromUri('content://x/y/My%20File.pdf?size=12')).toBe('My File.pdf')
    // DocumentsUI 的 document id 会把整条路径编码进去，解码后还要再取末段。
    expect(
      attachmentNameFromUri(
        'content://com.android.providers.downloads.documents/document/raw%3A%2Fstorage%2Femulated%2F0%2FDownload%2Fmu-test1.txt',
      ),
    ).toBe('mu-test1.txt')
    expect(attachmentNameFromUri('content://media/external/file/1000000148')).toBe('attachment')
  })

  it('没有可用末段时给一个安全默认名', () => {
    expect(attachmentNameFromUri('')).toBe('attachment')
    expect(attachmentNameFromUri('content://document')).toBe('attachment')
  })

  it('兼容层抛出的内部 TypeError 不原样弹给用户', () => {
    expect(pickAppErrorMessage(new TypeError('i.query is not a function'))).toBe(
      '这个环境读取不了所选文件，换一个文件或文件管理器再试',
    )
    expect(pickAppErrorMessage(new Error('文件超过 20 MB 上限'))).toBe('文件超过 20 MB 上限')
    expect(pickAppErrorMessage('')).toBe('选择文件失败')
  })
})

describe('closeQuietly 关闭原生资源', () => {
  const scope = globalThis as { plus?: any }

  afterEach(() => {
    delete scope.plus
  })

  it('对象有 close 方法时正常调用', () => {
    let closed = 0
    closeQuietly({
      close: () => {
        closed += 1
      },
    })
    expect(closed).toBe(1)
  })

  it('close 不是函数时不抛异常', () => {
    expect(() => closeQuietly({})).not.toThrow()
    expect(() => closeQuietly({ close: undefined })).not.toThrow()
    expect(() => closeQuietly(null)).not.toThrow()
  })

  it('plus 不存在时不抛异常', () => {
    expect(scope.plus).toBeUndefined()
    expect(() => closeQuietly({ close: undefined })).not.toThrow()
  })

  it('close 抛异常时不把异常抛出去', () => {
    expect(() =>
      closeQuietly({
        close: () => {
          throw new TypeError('i.close is not a function')
        },
      }),
    ).not.toThrow()
  })

  it('对象没有 close 时退回 plus.android.invoke', () => {
    const calls: Array<{ target: unknown; method: string }> = []
    const target = { close: undefined }
    scope.plus = {
      android: {
        invoke: (instance: unknown, method: string) => {
          calls.push({ target: instance, method })
        },
      },
    }
    expect(() => closeQuietly(target)).not.toThrow()
    expect(calls).toEqual([{ target, method: 'close' }])
  })

  it('plus.android.invoke 也失败时不抛异常', () => {
    scope.plus = {
      android: {
        invoke: () => {
          throw new TypeError('i.close is not a function')
        },
      },
    }
    expect(() => closeQuietly({})).not.toThrow()
  })
})