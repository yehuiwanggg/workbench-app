import { describe, expect, it } from 'vitest'
import { userMessageFiles, userMessageText } from '../user-message'

describe('用户消息展示文本', () => {
  it('去掉 [图片] 和 [文件] 标记行', () => {
    const text = '看这个\n[图片]\n[文件] screenshot.png\n[文件] 报告.pdf'
    expect(userMessageText(text)).toBe('看这个')
  })

  it('只留用户输入，去首尾空白', () => {
    expect(userMessageText('  发个文件\n[文件] a.zip\n')).toBe('发个文件')
  })

  it('只剩标记时返回空串', () => {
    expect(userMessageText('[图片]\n[文件] a.png')).toBe('')
  })

  it('本地乐观消息和服务端回显裁完后一致（用于去重）', () => {
    const local = '测试\n[文件] a.docx'
    const echo = '测试\n[图片]\n[文件] shot.jpg\n[文件] a.docx'
    expect(userMessageText(local)).toBe(userMessageText(echo))
  })
})

describe('用户消息附件名', () => {
  it('提取文件行名称并去重', () => {
    const text = '测试\n[文件] a.docx\n[文件] b.jpg\n[文件] a.docx\n[图片]'
    expect(userMessageFiles(text)).toEqual(['a.docx', 'b.jpg'])
  })

  it('没有文件行时返回空数组', () => {
    expect(userMessageFiles('普通消息\n[图片]')).toEqual([])
  })

  it('忽略空的文件行', () => {
    expect(userMessageFiles('[文件] \n[文件] c.pdf')).toEqual(['c.pdf'])
  })
})