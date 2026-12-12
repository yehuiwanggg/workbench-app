/** 会话排队区的一行消息；content 是 DSH inbox 的原始内容块。 */
export interface QueueRow {
  id: string
  placement: string
  content: unknown[]
}