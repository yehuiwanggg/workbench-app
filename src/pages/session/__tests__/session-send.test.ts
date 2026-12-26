import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { ChatTimelineItem } from '@/components/chat/turn-model'
import type { PickedAttachment } from '@/services/attachment-picker'
import { useSessionSend } from '../useSessionSend'

vi.mock('@/api/gateway', () => {
  class GatewayError extends Error {
    readonly code: string
    readonly statusCode: number
    readonly retryable: boolean
    constructor(statusCode: number, body: { code?: string; message?: string }) {
      super(body.message || '本机工作台暂时不可用')
      this.name = 'GatewayError'
      this.code = body.code || 'gateway_error'
      this.statusCode = statusCode
      this.retryable = statusCode === 0 || statusCode === 502 || statusCode === 503 || statusCode === 504
    }
  }
  return {
    GatewayError,
    createGatewaySession: vi.fn(),
    executeGatewayCommand: vi.fn(),
    interruptGatewaySubagent: vi.fn(),
    promptGatewaySession: vi.fn(),
    promptGatewaySubagent: vi.fn(),
    selectGatewaySessionModel: vi.fn(),
    setGatewaySessionPermission: vi.fn(),
    stopGatewaySession: vi.fn(),
    uploadGatewayAttachment: vi.fn(),
  }
})

vi.mock('@/services/attachment-picker', () => ({
  MAX_ATTACHMENTS: 5,
  MAX_ATTACHMENT_BYTES: 20 * 1024 * 1024,
  readAttachmentBase64: vi.fn(),
  releaseAttachment: vi.fn(),
}))

const outboxState = vi.hoisted(() => ({
  items: [] as Array<{ id: string; sessionId: string; text: string; createdAt: number }>,
}))

vi.mock('@/services/outbox', () => ({
  loadOutbox: () => outboxState.items,
  saveOutbox: (items: Array<{ id: string; sessionId: string; text: string; createdAt: number }>) => {
    outboxState.items = items
    return items
  },
  enqueueOutbox: (sessionId: string, text: string) => {
    outboxState.items = [...outboxState.items, { id: 'out-1', sessionId, text, createdAt: 1 }]
    return outboxState.items
  },
  removeOutboxItem: (id: string) => {
    outboxState.items = outboxState.items.filter((item) => item.id !== id)
    return outboxState.items
  },
}))

vi.mock('@/services/bindings', () => ({
  currentBinding: () => ({
    id: 'wb1',
    name: '电脑',
    gatewayUrl: 'http://127.0.0.1:8792/remote-gateway',
    deviceToken: 'tok',
    deviceId: 'dev',
    pairedAt: '2026-12-26T00:00:00.000Z',
  }),
}))

vi.mock('@/services/workbench-connection', () => ({
  errorText: (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback),
}))

vi.mock('@/api/queued-tasks', () => ({
  createQueuedTask: vi.fn(),
}))

import {
  GatewayError,
  createGatewaySession,
  executeGatewayCommand,
  interruptGatewaySubagent,
  promptGatewaySession,
  promptGatewaySubagent,
  selectGatewaySessionModel,
  setGatewaySessionPermission,
  stopGatewaySession,
  uploadGatewayAttachment,
} from '@/api/gateway'
import { readAttachmentBase64, releaseAttachment } from '@/services/attachment-picker'
import { createQueuedTask } from '@/api/queued-tasks'

function attachment(name: string, kind: 'image' | 'file', size = 3): PickedAttachment {
  return { name, size, path: `file:///cache/wb-import-${name}`, kind, mediaType: kind === 'image' ? 'image/png' : 'application/pdf' } as PickedAttachment
}

function setup(overrides: Record<string, unknown> = {}) {
  const sessionId = ref('s1')
  const draftMode = ref(false)
  const draftModel = ref<{ provider: string; model: string; reasoningEffort?: string } | null>(null)
  const draftPermission = ref<string | null>(null)
  const online = ref(true)
  const running = ref(false)
  const sessionMissing = ref(false)
  const isSubagent = ref(false)
  const readOnly = ref(false)
  const subagentParent = ref('parent-1')
  const messages = ref<ChatTimelineItem[]>([])
  const options = {
    sessionId,
    draftMode,
    draftModel,
    draftPermission,
    online,
    running,
    sessionMissing,
    isSubagent,
    readOnly,
    subagentParent,
    messages,
    isLoaded: () => true,
    markLoaded: vi.fn(),
    restoreInput: vi.fn(),
    toast: vi.fn(),
    pinToBottom: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    refreshQueue: vi.fn(),
    refreshGoal: vi.fn(),
    refreshTodos: vi.fn(),
    startFollowing: vi.fn(),
    startTodoPolling: vi.fn(),
    stopPolling: vi.fn(),
    scheduleConnectionProbe: vi.fn(),
    markSessionMissing: vi.fn(),
    isSessionMissingError: vi.fn(() => false),
    registerLocalImages: vi.fn(() => [{ id: 'local-img', mediaType: 'image/png', width: 10, height: 10 }]),
    ...overrides,
  }
  const send = useSessionSend(options as never)
  return {
    send,
    options,
    sessionId,
    draftMode,
    draftModel,
    draftPermission,
    online,
    running,
    sessionMissing,
    isSubagent,
    readOnly,
    messages,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  outboxState.items = []
  vi.mocked(promptGatewaySession).mockResolvedValue({ ok: true, accepted: true, requestId: 'r1' })
  vi.mocked(readAttachmentBase64).mockResolvedValue('QUFB')
  vi.mocked(uploadGatewayAttachment).mockResolvedValue({ ok: true, sessionId: 's1', receiptId: 'receipt-1' })
  vi.mocked(stopGatewaySession).mockResolvedValue({ ok: true, accepted: true, interrupted: 0 })
  vi.mocked(interruptGatewaySubagent).mockResolvedValue({ ok: true, accepted: true })
  vi.mocked(executeGatewayCommand).mockResolvedValue({ ok: true, accepted: true, commandId: null })
  vi.mocked(promptGatewaySubagent).mockResolvedValue({ ok: true, accepted: true, messageId: 'm1' })
  vi.mocked(createGatewaySession).mockResolvedValue({ session: { id: 'new-1' } } as never)
})

describe('会话发送 composable', () => {
  it('纯文本发送成功：先画本地气泡，再调用 prompt 并刷新', async () => {
    const { send, options, messages, running } = setup()
    await expect(send.send('你好')).resolves.toBe(true)
    expect(promptGatewaySession).toHaveBeenCalledWith('s1', '你好', [])
    expect(messages.value).toHaveLength(1)
    expect(messages.value[0]).toMatchObject({ role: 'user', text: '你好' })
    expect(running.value).toBe(true)
    expect(options.refresh).toHaveBeenCalledWith(true)
    expect(send.sending.value).toBe(false)
  })

  it('斜杠命令交给 DSH 执行并刷新目标/待办/时间线', async () => {
    const { send, options, messages } = setup()
    await expect(send.send('/plan 新计划')).resolves.toBe(true)
    expect(executeGatewayCommand).toHaveBeenCalledWith('s1', '/plan 新计划')
    expect(promptGatewaySession).not.toHaveBeenCalled()
    expect(options.refreshGoal).toHaveBeenCalled()
    expect(options.refreshTodos).toHaveBeenCalled()
    expect(options.refresh).toHaveBeenCalledWith(true)
    expect(messages.value).toHaveLength(0)
  })

  it('草稿会话首条消息创建会话并写回模型/权限', async () => {
    const { send, sessionId, draftMode, draftModel, draftPermission, options } = setup()
    draftMode.value = true
    draftModel.value = { provider: 'p', model: 'm' }
    draftPermission.value = 'ask'
    await expect(send.send('第一条')).resolves.toBe(true)
    expect(createGatewaySession).toHaveBeenCalled()
    expect(sessionId.value).toBe('new-1')
    expect(draftMode.value).toBe(false)
    expect(selectGatewaySessionModel).toHaveBeenCalledWith('new-1', { provider: 'p', model: 'm' })
    expect(setGatewaySessionPermission).toHaveBeenCalledWith('new-1', 'ask')
    expect(options.markLoaded).toHaveBeenCalled()
    expect(options.startFollowing).toHaveBeenCalled()
    expect(options.startTodoPolling).toHaveBeenCalled()
    expect(promptGatewaySession).toHaveBeenCalledWith('new-1', '第一条', [])
  })

  it('带图片与文档发送：文档名进入展示文本，上传回执一起提交', async () => {
    const { send, messages } = setup()
    const files = [attachment('a.png', 'image'), attachment('报告.pdf', 'file')]
    await expect(send.send('看看这个', files)).resolves.toBe(true)
    expect(uploadGatewayAttachment).toHaveBeenCalledTimes(2)
    expect(promptGatewaySession).toHaveBeenCalledWith('s1', '看看这个', [
      { name: 'a.png', receiptId: 'receipt-1' },
      { name: '报告.pdf', receiptId: 'receipt-1' },
    ])
    expect(messages.value[0]).toMatchObject({ text: '看看这个\n[文件] 报告.pdf', pending: false })
    expect(releaseAttachment).toHaveBeenCalledTimes(2)
  })

  it('附件超过 20 MB 时在读取前拦下并恢复输入区', async () => {
    const { send, options } = setup()
    const big = attachment('big.pdf', 'file', 20 * 1024 * 1024 + 1)
    await expect(send.send('发文件', [big])).resolves.toBe(false)
    expect(readAttachmentBase64).not.toHaveBeenCalled()
    expect(promptGatewaySession).not.toHaveBeenCalled()
    expect(options.restoreInput).toHaveBeenCalledWith('发文件', [big])
    expect(options.toast).toHaveBeenCalledWith('「big.pdf」超过 20 MB 上限')
  })

  it('附件读取失败时不会先创建草稿会话', async () => {
    const { send, options, draftMode } = setup()
    draftMode.value = true
    vi.mocked(readAttachmentBase64).mockRejectedValueOnce(new Error('无法访问文件'))
    const file = attachment('a.png', 'image')
    await expect(send.send('发图', [file])).resolves.toBe(false)
    expect(createGatewaySession).not.toHaveBeenCalled()
    expect(options.restoreInput).toHaveBeenCalledWith('发图', [file])
    expect(options.toast.mock.calls[0]?.[0]).toContain('读取「a.png」失败')
  })

  it('电脑离线时把纯文本排到控制面离线队列，不进入本机发件箱', async () => {
    const { send, options, online, messages } = setup()
    vi.mocked(promptGatewaySession).mockRejectedValueOnce(new GatewayError(0, { message: '网关连不上' }))
    vi.mocked(createQueuedTask).mockResolvedValueOnce({ task: {} } as never)
    await expect(send.send('稍后再发')).resolves.toBe(false)
    expect(online.value).toBe(false)
    expect(options.scheduleConnectionProbe).toHaveBeenCalled()
    expect(createQueuedTask).toHaveBeenCalledWith({ workbenchId: 'wb1', sessionId: 's1', prompt: '稍后再发' })
    expect(send.sessionOutbox.value).toEqual([])
    expect(messages.value).toHaveLength(0)
    expect(options.toast).toHaveBeenCalledWith('电脑离线，已加入离线队列，上线后执行一次')
  })

  it('控制面也不可达时退回本机发件箱，手动重试成功后移除', async () => {
    const { send, options, online } = setup()
    vi.mocked(promptGatewaySession).mockRejectedValueOnce(new GatewayError(0, { message: '网关连不上' }))
    vi.mocked(createQueuedTask).mockRejectedValueOnce(new Error('控制面连不上'))
    await expect(send.send('稍后再发')).resolves.toBe(false)
    expect(send.sessionOutbox.value).toHaveLength(1)
    expect(send.sessionOutbox.value[0]).toMatchObject({ sessionId: 's1', text: '稍后再发' })
    expect(options.toast).toHaveBeenCalledWith('网络不可用，消息已存为待发送，可在输入框上方重试')
    const item = send.sessionOutbox.value[0]!
    // 网络恢复后由连接探测把在线状态置回，用户再手动重试。
    online.value = true
    await send.retryOutbox(item)
    expect(promptGatewaySession).toHaveBeenCalledWith('s1', '稍后再发', [])
    expect(send.sessionOutbox.value).toEqual([])
    expect(options.toast).toHaveBeenCalledWith('已重新发送')
  })

  it('会话已归档时禁止发送，并把内容还回输入区', async () => {
    const { send, options } = setup()
    vi.mocked(promptGatewaySession).mockRejectedValueOnce(new Error('session/not-found'))
    options.isSessionMissingError.mockReturnValue(true)
    await expect(send.send('还在吗')).resolves.toBe(false)
    expect(options.restoreInput).toHaveBeenCalledWith('还在吗', [])
    expect(options.markSessionMissing).toHaveBeenCalled()
    expect(options.toast).toHaveBeenCalledWith('会话已在桌面端归档或删除，不能再发送')
  })

  it('子智能体只读时拒绝发送，可续聊时走子代理接口', async () => {
    const { send, options, isSubagent, readOnly } = setup()
    isSubagent.value = true
    readOnly.value = true
    await expect(send.send('继续')).resolves.toBe(false)
    expect(options.toast).toHaveBeenCalledWith('这个子智能体只读，不能继续对话')
    readOnly.value = false
    await expect(send.send(' 继续 ')).resolves.toBe(true)
    expect(promptGatewaySubagent).toHaveBeenCalledWith('parent-1', 's1', '继续')
    expect(promptGatewaySession).not.toHaveBeenCalled()
  })

  it('停止：父会话调用 stopGatewaySession 并停轮询；子智能体调用 interrupt', async () => {
    const { send, options, running, isSubagent, readOnly } = setup()
    running.value = true
    await send.stop()
    expect(stopGatewaySession).toHaveBeenCalledWith('s1')
    expect(options.stopPolling).toHaveBeenCalled()
    expect(running.value).toBe(false)
    expect(options.refresh).toHaveBeenCalledWith(true)

    vi.clearAllMocks()
    isSubagent.value = true
    readOnly.value = false
    running.value = true
    await send.stop()
    expect(interruptGatewaySubagent).toHaveBeenCalledWith('parent-1', 's1')
    expect(stopGatewaySession).not.toHaveBeenCalled()
    expect(running.value).toBe(false)
  })
})
