import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, type PickedAttachment } from '@/services/attachment-picker'

export interface OutgoingPayload {
  files: PickedAttachment[]
  images: PickedAttachment[]
  documents: PickedAttachment[]
  displayText: string
}

/** 把输入文字与附件拆成发送所需的部分：图片走缩略图占位，文档追加文件名。 */
export function buildOutgoingPayload(text: string, attachments: PickedAttachment[]): OutgoingPayload {
  const files = attachments.slice(0, MAX_ATTACHMENTS)
  const images = files.filter((file) => file.kind === 'image')
  const documents = files.filter((file) => file.kind !== 'image')
  const displayText = [text, ...documents.map((file) => `[文件] ${file.name}`)]
    .filter((line) => line !== '')
    .join('\n')
  return { files, images, documents, displayText }
}

export function assertAttachmentWithinLimit(file: PickedAttachment, maxBytes = MAX_ATTACHMENT_BYTES): void {
  if (file.size > maxBytes) throw new Error(`「${file.name}」超过 20 MB 上限`)
}

/** 网络失败时只有“已有会话、纯文本、非本次新建”的消息可以排队。 */
export function canQueueOfflineSend(input: {
  networkFailure: boolean
  sessionId: string
  text: string
  fileCount: number
  createdInSend: boolean
}): boolean {
  return input.networkFailure
    && input.sessionId !== ''
    && input.text.trim() !== ''
    && input.fileCount === 0
    && !input.createdInSend
}
