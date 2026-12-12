import { describe, expect, it } from 'vitest'
import { attachmentNameFromUri, pickAppErrorMessage } from '@/services/attachment-picker'

describe('附件选择兜底', () => {
  it('取不到 DISPLAY_NAME 时用 URI 末段当文件名', () => {
    expect(attachmentNameFromUri('content://downloads/all_downloads/12/report.pdf')).toBe('report.pdf')
    expect(attachmentNameFromUri('content://x/y/My%20File.pdf?size=12')).toBe('My File.pdf')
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