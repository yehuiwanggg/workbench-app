import { describe, expect, it } from 'vitest'
import { errorText } from '@/services/workbench-connection'

describe('错误文案', () => {
  it('uni.request 的超时/中断不原样弹给用户', () => {
    expect(errorText(new Error('request:fail abort statusCode:-1 timeout'))).toBe('网络有点慢，请稍后重试')
    expect(errorText(new Error('request:fail abort'))).toBe('网络有点慢，请稍后重试')
  })

  it('业务错误保留原文', () => {
    expect(errorText(new Error('文件超过 20 MB 上限'))).toBe('文件超过 20 MB 上限')
  })

  it('空错误用兜底文案', () => {
    expect(errorText('', '保存失败')).toBe('保存失败')
    expect(errorText(new Error(''))).toBe('操作失败，请稍后重试')
  })
})