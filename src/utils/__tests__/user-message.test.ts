import { describe, expect, it } from 'vitest'
import { userMessageText } from '../user-message'

describe('用户消息展示文本', () => {
  it('去掉 [图片] 标记行', () => {
    expect(userMessageText('看这个\n[图片]\n[图片]', true)).toBe('看这个')
  })

  it('有图片时去掉图片附件的文件名行', () => {
    const text = '测试\n[文件] screenshot.png\n[文件] photo.JPG\n[图片]'
    expect(userMessageText(text, true)).toBe('测试')
  })

  it('有图片时保留文档附件名', () => {
    const text = '看下\n[文件] 报告.pdf\n[图片]'
    expect(userMessageText(text, true)).toBe('看下\n[文件] 报告.pdf')
  })

  it('没有图片时保留文件行，未压缩的空白会被裁掉', () => {
    expect(userMessageText('发个文件\n[文件] a.zip\n', false)).toBe('发个文件\n[文件] a.zip')
  })

  it('只剩标记时返回空串', () => {
    expect(userMessageText('[图片]\n[文件] a.png', true)).toBe('')
  })
})