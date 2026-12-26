import { describe, expect, it } from 'vitest'
import type { PickedAttachment } from '@/services/attachment-picker'
import {
  assertAttachmentWithinLimit,
  buildOutgoingPayload,
  canQueueOfflineSend,
} from '../send-helpers'

function file(name: string, kind: 'image' | 'file', size = 10): PickedAttachment {
  return { name, size, path: `file:///cache/wb-import-${name}`, kind, mediaType: kind === 'image' ? 'image/png' : 'application/pdf' } as PickedAttachment
}

describe('会话发送辅助', () => {
  it('图片不进文本，文档追加文件名', () => {
    const payload = buildOutgoingPayload('看看这个', [file('a.png', 'image'), file('报告.pdf', 'file')])
    expect(payload.images.map((item) => item.name)).toEqual(['a.png'])
    expect(payload.documents.map((item) => item.name)).toEqual(['报告.pdf'])
    expect(payload.displayText).toBe('看看这个\n[文件] 报告.pdf')
  })

  it('只有纯图片消息时展示文本为空', () => {
    const payload = buildOutgoingPayload('', [file('a.png', 'image')])
    expect(payload.displayText).toBe('')
    expect(payload.files).toHaveLength(1)
  })

  it('超过 20 MB 的附件在读取前被拦下', () => {
    expect(() => assertAttachmentWithinLimit(file('big.pdf', 'file', 20 * 1024 * 1024 + 1))).toThrow('超过 20 MB 上限')
    expect(() => assertAttachmentWithinLimit(file('ok.pdf', 'file', 20 * 1024 * 1024))).not.toThrow()
  })

  it('只有已有会话、纯文本、非新建的消息可以排队', () => {
    const base = { networkFailure: true, sessionId: 's1', text: '继续', fileCount: 0, createdInSend: false }
    expect(canQueueOfflineSend(base)).toBe(true)
    expect(canQueueOfflineSend({ ...base, networkFailure: false })).toBe(false)
    expect(canQueueOfflineSend({ ...base, sessionId: '' })).toBe(false)
    expect(canQueueOfflineSend({ ...base, text: '   ' })).toBe(false)
    expect(canQueueOfflineSend({ ...base, fileCount: 1 })).toBe(false)
    expect(canQueueOfflineSend({ ...base, createdInSend: true })).toBe(false)
  })
})
