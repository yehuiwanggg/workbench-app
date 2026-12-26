import { computed, ref, type Ref } from 'vue'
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
  type GatewayImageRef,
  type GatewayPromptAttachment,
} from '@/api/gateway'
import {
  readAttachmentBase64,
  releaseAttachment,
  type PickedAttachment,
} from '@/services/attachment-picker'
import { assertAttachmentWithinLimit, buildOutgoingPayload, canQueueOfflineSend } from './send-helpers'
import { currentBinding } from '@/services/bindings'
import { errorText } from '@/services/workbench-connection'
import {
  enqueueOutbox,
  loadOutbox,
  removeOutboxItem,
  saveOutbox,
  type OutboxItem,
} from '@/services/outbox'
import { createQueuedTask } from '@/api/queued-tasks'
import type { ChatTimelineItem } from '@/components/chat/turn-model'

export interface SessionSendOptions {
  sessionId: Ref<string>
  draftMode: Ref<boolean>
  draftModel: Ref<{ provider: string; model: string; reasoningEffort?: string } | null>
  draftPermission: Ref<string | null>
  online: Ref<boolean>
  running: Ref<boolean>
  sessionMissing: Ref<boolean>
  isSubagent: Ref<boolean>
  readOnly: Ref<boolean>
  subagentParent: Ref<string>
  messages: Ref<ChatTimelineItem[]>
  isLoaded: () => boolean
  markLoaded: () => void
  restoreInput: (text: string, files: PickedAttachment[]) => void
  toast: (text: string) => void
  pinToBottom: (animate?: boolean) => Promise<void>
  refresh: (force?: boolean) => Promise<unknown>
  refreshQueue: () => void | Promise<unknown>
  refreshGoal: () => void | Promise<unknown>
  refreshTodos: () => void | Promise<unknown>
  startFollowing: () => void
  startTodoPolling: () => void
  stopPolling: () => void
  scheduleConnectionProbe: (delay?: number) => void
  markSessionMissing: () => void
  isSessionMissingError: (cause: unknown) => boolean
  registerLocalImages: (files: PickedAttachment[]) => GatewayImageRef[]
}

/**
 * 会话页发送、停止与发件箱：命令分流、草稿会话创建、附件预校验/上传、
 * 失败恢复输入区、电脑离线时排到控制面离线队列或本机发件箱。
 */
export function useSessionSend(options: SessionSendOptions) {
  const {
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
  } = options
  const sending = ref(false)
  const outbox = ref<OutboxItem[]>(loadOutbox())
  const sessionOutbox = computed(() => outbox.value.filter((item) => item.sessionId === sessionId.value))
  const outboxSheetVisible = ref(false)
  const outboxSheetItems = ref<Array<{ id: string; label: string; danger?: boolean }>>([])
  const outboxClearConfirm = ref(false)

  async function send(text: string, attachments: PickedAttachment[] = []): Promise<boolean> {
    if (sending.value) return false
    if (sessionMissing.value) {
      options.toast('会话已在桌面端归档或删除，不能再发送')
      return false
    }
    // 离线时先把话拦住，不然要等十几秒超时才知道发不出去。
    if (!online.value) {
      options.toast('工作台离线，暂时不能发送')
      return false
    }
    // 子智能体续聊走独立接口（prompt 到子会话），不经过父会话的 prompt。
    if (isSubagent.value) {
      if (readOnly.value) {
        options.toast('这个子智能体只读，不能继续对话')
        return false
      }
      if (attachments.length > 0) {
        options.toast('子智能体暂不支持附件')
        return false
      }
      const subagentText = text.trim()
      if (subagentText === '') return false
      sending.value = true
      try {
        await promptGatewaySubagent(subagentParent.value, sessionId.value, subagentText)
        running.value = true
        setTimeout(() => void options.refresh(true), 250)
        return true
      } catch (cause) {
        options.restoreInput(subagentText, [])
        if (options.isSessionMissingError(cause)) options.markSessionMissing()
        options.toast(errorText(cause, '发送失败'))
        return false
      } finally {
        sending.value = false
      }
    }
    // 斜杠命令（/plan、/goal ...）交给 DSH 自己解析，不发给模型。
    // 带附件时按普通消息处理，避免命令和附件混在一起。
    const commandLine = text.trim()
    if (commandLine.startsWith('/') && attachments.length === 0) {
      if (draftMode.value) {
        options.toast('先发一条消息创建会话，再用 / 命令')
        return false
      }
      sending.value = true
      try {
        const result = await executeGatewayCommand(sessionId.value, commandLine)
        if (!result.accepted) throw new Error('命令没有被接受')
        void options.refreshGoal()
        void options.refreshTodos()
        // 命令可能改变目标/计划并写入时间线，刷新一次让结果立刻可见。
        void options.refresh(true)
        return true
      } catch (cause) {
        // 命令没执行成功就把原文还回输入区，省得用户重打。
        options.restoreInput(commandLine, [])
        if (options.isSessionMissingError(cause)) options.markSessionMissing()
        options.toast(errorText(cause, '命令执行失败'))
        return false
      } finally {
        sending.value = false
      }
    }
    // 当前轮还在跑时，这条消息会进 DSH 队列；先记下来，受理后立刻给排队反馈。
    const queueing = running.value
    sending.value = true
    const { files, images, displayText } = buildOutgoingPayload(text, attachments)
    const target = currentBinding()
    const checkDestination = () => {
      const active = currentBinding()
      if (files.length && (!target || active?.id !== target.id || active.deviceToken !== target.deviceToken)) {
        throw new Error('工作台连接已切换，已停止发送附件')
      }
    }
    // 图片不走文件名文本：本地先按缩略图占位（发送期间盖加载层），
    // 文档仍保留文件名，服务端回显后 displayUserText 会去掉图片名。
    // 排队消息不会立刻进时间线（要等轮到它执行才有 user 事件），
    // 先画一条本地气泡会在手机上留下一条永远不被服务端确认的“假对话”。
    // 运行中只刷排队区，让排队列表给出受理反馈。
    const optimistic: ChatTimelineItem | null = queueing
      ? null
      : {
          key: `local-${Date.now()}`,
          role: 'user',
          text: displayText,
          ...(images.length > 0 ? { imageRefs: options.registerLocalImages(images), pending: true } : {}),
        }
    if (optimistic !== null) messages.value = [...messages.value, optimistic]
    // 草稿会话本次发送里是否新建了会话：失败时用来区分「会话已建但消息没发出」。
    let createdInSend = false
    try {
      await options.pinToBottom(true)
      checkDestination()
      // 先把附件大小校验和读取做完，再创建草稿会话：
      // 附件读取失败时不会在列表里留下一条没有任何消息的空会话。
      const prepared: Array<{ file: PickedAttachment; data: string }> = []
      for (const file of files) {
        assertAttachmentWithinLimit(file)
        let data = ''
        try {
          data = await readAttachmentBase64(file)
        } catch (cause) {
          // 把失败钉到具体文件上：手机端排障时能分清是选图、读文件还是上传。
          throw new Error(`读取「${file.name}」失败：${errorText(cause, '无法访问文件')}`)
        }
        checkDestination()
        prepared.push({ file, data })
      }
      if (draftMode.value) {
        // 草稿会话的第一条消息：先创建会话，再把消息发进去。
        const created = await createGatewaySession()
        const id = created.session?.id || created.sessionId || created.id || ''
        if (id === '') throw new Error('工作台没有返回会话 id')
        createdInSend = true
        sessionId.value = id
        draftMode.value = false
        // 把草稿里预选的模型/权限写回新会话；失败不阻塞第一条消息。
        if (draftModel.value) {
          const selection = draftModel.value
          draftModel.value = null
          try {
            await selectGatewaySessionModel(id, selection)
          } catch {
            // 新会话没写回成功时保持默认模型。
          }
        }
        if (draftPermission.value) {
          const preset = draftPermission.value
          draftPermission.value = null
          try {
            await setGatewaySessionPermission(id, preset)
          } catch {
            // 权限写回失败时保持默认权限。
          }
        }
        // 会话刚创建：接上实时流和底部任务/排队轮询，行为与正常打开会话一致。
        options.markLoaded()
        options.startFollowing()
        options.startTodoPolling()
      }
      const receipts: GatewayPromptAttachment[] = []
      for (const { file, data } of prepared) {
        checkDestination()
        const uploaded = await uploadGatewayAttachment(sessionId.value, file.name, data, file.mediaType)
        receipts.push({ name: file.name, receiptId: uploaded.receiptId })
      }
      checkDestination()
      await promptGatewaySession(sessionId.value, text, receipts)
      // 附件已经上传、消息也被受理：本地占位不再需要加载层，
      // 等服务端回显替换成带真实 attachmentId 的正式消息。
      if (optimistic !== null) {
        messages.value = messages.value.map((item) =>
          item.key === optimistic.key ? { ...item, pending: false } : item,
        )
      }
      files.forEach(releaseAttachment)
      running.value = true
      // 运行中再发会进队列：受理后立刻提示并连拉两次 queue（第二次兜住 DSH 入队稍晚的情况），
      // 排队行不用等下一个 2.5 秒轮询。
      if (queueing) {
        options.toast('已加入排队')
        void options.refreshQueue()
        setTimeout(() => void options.refreshQueue(), 400)
      } else {
        void options.refreshQueue()
      }
      // 立刻刷一次拿到服务端排队/开始事件，比等下一轮轮询更跟手。
      await new Promise((resolve) => setTimeout(resolve, 180))
      await options.refresh(true)
      return true
    } catch (cause) {
      if (optimistic !== null) {
        messages.value = messages.value.filter((item) => item.key !== optimistic.key)
      }
      if (options.isSessionMissingError(cause)) {
        options.restoreInput(text, files)
        options.markSessionMissing()
        options.toast('会话已在桌面端归档或删除，不能再发送')
        return false
      }
      // 网关连不上时同步把输入区置灰，用户不用反复点发送试；随后自动重探。
      if (cause instanceof GatewayError && cause.statusCode === 0) {
        online.value = false
        options.scheduleConnectionProbe()
      }
      const networkFailure = !online.value
        || (cause instanceof GatewayError && (cause.statusCode === 0 || cause.retryable))
      const queued = canQueueOfflineSend({
        networkFailure,
        sessionId: sessionId.value,
        text,
        fileCount: files.length,
        createdInSend,
      })
      if (queued) {
        const bindingId = currentBinding()?.id ?? ''
        let queuedOnServer = false
        if (bindingId !== '') {
          try {
            // 电脑离线但控制面可达：排到服务端离线队列，电脑上线后按顺序执行一次。
            await createQueuedTask({
              workbenchId: bindingId,
              sessionId: sessionId.value,
              prompt: text.trim(),
            })
            queuedOnServer = true
          } catch {
            // 控制面也连不上时退回本机发件箱，不自动重放。
          }
        }
        if (queuedOnServer) {
          options.toast('电脑离线，已加入离线队列，上线后执行一次')
        } else {
          // 只存纯文本：附件缓存可能被系统回收，不能保证下次还能读到。
          outbox.value = enqueueOutbox(sessionId.value, text)
          options.toast('网络不可用，消息已存为待发送，可在输入框上方重试')
        }
      } else {
        // 失败时把内容还回输入区：草稿在发送时已经清掉，不恢复就真丢了。
        options.restoreInput(text, files)
        options.toast(createdInSend
          ? `会话已创建，但发送失败：${errorText(cause, '请重试')}`
          : errorText(cause, '发送失败'))
      }
      return false
    } finally {
      sending.value = false
    }
  }

  async function retryOutbox(item: OutboxItem): Promise<void> {
    if (!online.value) {
      options.toast('工作台离线，暂时不能发送')
      return
    }
    const ok = await send(item.text)
    if (ok) {
      outbox.value = removeOutboxItem(item.id)
      options.toast('已重新发送')
    }
  }

  function openOutbox(): void {
    const items = sessionOutbox.value
    if (items.length === 0) return
    outboxSheetItems.value = [
      ...items.map((item) => ({
        id: `retry:${item.id}`,
        label: `重试：${item.text.replace(/\s+/g, ' ').slice(0, 18)}`,
      })),
      { id: 'clear', label: '清空待发送', danger: true },
    ]
    outboxSheetVisible.value = true
  }

  function handleOutboxAction(id: string): void {
    outboxSheetVisible.value = false
    if (id === 'clear') {
      outboxClearConfirm.value = true
      return
    }
    if (id.startsWith('retry:')) {
      const item = sessionOutbox.value.find((entry) => entry.id === id.slice(6))
      if (item) void retryOutbox(item)
    }
  }

  function confirmClearOutbox(): void {
    outboxClearConfirm.value = false
    outbox.value = saveOutbox(outbox.value.filter((item) => item.sessionId !== sessionId.value))
    options.toast('已清空')
  }

  async function stop(): Promise<void> {
    if (isSubagent.value) {
      if (readOnly.value) return
      try {
        await interruptGatewaySubagent(subagentParent.value, sessionId.value)
        running.value = false
        await options.refresh(true)
      } catch (cause) {
        if (options.isSessionMissingError(cause)) options.markSessionMissing()
        options.toast(errorText(cause, '停止失败'))
      }
      return
    }
    try {
      await stopGatewaySession(sessionId.value)
      running.value = false
      options.stopPolling()
      await options.refresh(true)
    } catch (cause) {
      if (options.isSessionMissingError(cause)) options.markSessionMissing()
      options.toast(errorText(cause, '停止失败'))
    }
  }

  return {
    sending,
    outbox,
    sessionOutbox,
    outboxSheetVisible,
    outboxSheetItems,
    outboxClearConfirm,
    send,
    stop,
    retryOutbox,
    openOutbox,
    handleOutboxAction,
    confirmClearOutbox,
  }
}
