import type { GatewayImageRef, GatewayTimelineItem } from '@/api/gateway'
import type { ChatTimelineItem } from './turn-model'
import type { ExecutionStep } from './execution-types'

/** 这两类文本是 DSH 每轮注入给模型的上下文，不是用户真正发出去的消息。 */
export const INJECTED_CONTEXT_PREFIXES = ['项目记忆（自动注入', '用户长期记忆（dsh-memory-keeper）']

export function isInjectedContext(text: string): boolean {
  const head = text.trimStart()
  return INJECTED_CONTEXT_PREFIXES.some((prefix) => head.startsWith(prefix))
}

export const TOOL_LABELS: Record<string, string> = {
  bash: '运行命令',
  shell: '运行命令',
  run_command: '运行命令',
  terminal: '运行命令',
  read: '读取文件',
  read_file: '读取文件',
  write: '写入文件',
  write_file: '写入文件',
  edit: '编辑文件',
  grep: '搜索内容',
  glob: '查找文件',
  web_search: '搜索网页',
}

export function truncate(value: string, max = 72): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/** 从工具参数里挑一段最能说明当前动作的值，放在执行卡的标题下。 */
export function toolArgumentOf(item: GatewayTimelineItem): string {
  let value: unknown = item.arguments
  if (typeof value === 'string') {
    const raw = value.trim()
    if (raw === '') return ''
    try {
      value = JSON.parse(raw)
    } catch {
      return truncate(raw)
    }
  }
  if (value === null || typeof value !== 'object') return ''
  const record = value as Record<string, unknown>
  for (const key of ['command', 'file_path', 'pattern', 'path', 'query', 'url', 'description', 'prompt']) {
    const next = record[key]
    if (typeof next === 'string' && next.trim() !== '') return truncate(next.trim())
  }
  const queries = record.queries
  if (Array.isArray(queries) && typeof queries[0] === 'string' && queries[0].trim() !== '') {
    return truncate(queries[0].trim())
  }
  return ''
}

export function executionStepOf(item: GatewayTimelineItem): Pick<ExecutionStep, 'label' | 'meta'> {
  const name = item.toolName || ''
  return {
    label: TOOL_LABELS[name] ?? (name || '执行工具'),
    meta: toolArgumentOf(item),
  }
}

/**
 * 错误码到用户可读文案：与桌面端 DSH 的 failureMessage 口径一致，
 * 手机端不直接展示 provider 返回的英文/原始报错，除非没有已知错误码。
 */
export function failureTextOf(message: string, code?: string): string {
  switch (code) {
    case 'ACCOUNT_SIGNED_OUT':
      return '任务已因退出 DeepSeek 登录而停止。'
    case 'INTERRUPTED':
      return 'DSH 进程在本轮完成前退出（例如被强制结束、崩溃或关闭超时），重新启动后本轮已中止。未完成的工具调用结果未知。'
    case 'ACCOUNT_SIGN_IN_REQUIRED':
      return '请先登录 DeepSeek，并确认请求地址支持账号认证。'
    case 'QUOTA':
    case 'ACCOUNT_QUOTA':
      return '当前请求的额度已用尽'
    case 'AUTH':
      return 'API 密钥无效'
    default: {
      const text = message.trim()
      return text !== '' ? text : '模型请求失败，请稍后重试'
    }
  }
}

/** 合并相邻 assistant 片段时，图片引用也要按 attachmentId 去重合并，避免截图跟着片段被丢掉。 */
function mergeImageRefs(
  previous: GatewayImageRef[] | undefined,
  next: GatewayImageRef[] | undefined,
): GatewayImageRef[] | undefined {
  if (!next || next.length === 0) return previous
  const merged = previous ? [...previous] : []
  const seen = new Set(merged.map((ref) => ref.attachmentId))
  for (const ref of next) {
    if (seen.has(ref.attachmentId)) continue
    seen.add(ref.attachmentId)
    merged.push(ref)
  }
  return merged
}

/**
 * 连续 assistant 事件是同一轮回复被切成的多段，拼回一个气泡才像桌面端的一整段回答；
 * 工具调用单独抽成细行，不混进正文里打断阅读。
 */
export function toChatItems(items: GatewayTimelineItem[]): ChatTimelineItem[] {
  const result: ChatTimelineItem[] = []
  items.forEach((item, index) => {
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    const reasoning = typeof item.reasoning === 'string' ? item.reasoning.trim() : ''
    const hasContentKind = item.kind === 'user' || item.kind === 'assistant'
    if (hasContentKind && text === '' && reasoning === '') return
    // 工具事件会同时来自历史时间线和实时 follow，统一按 callId 归并，
    // 避免同一个工具调用在消息流里出现两次。
    const key = item.kind === 'tool' && item.callId ? `tool-${item.callId}` : `${item.seq ?? index}-${item.kind}`
    if (item.kind === 'error') {
      result.push({
        key,
        role: 'error',
        text: failureTextOf(text, item.code),
        seq: item.seq,
        ...(item.code ? { code: item.code } : {}),
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
      return
    }
    if (item.kind === 'retry') {
      const retry = typeof item.retry === 'number' ? item.retry : undefined
      const maxRetries = typeof item.maxRetries === 'number' ? item.maxRetries : undefined
      result.push({
        key,
        role: 'note',
        text: failureTextOf(text, item.code),
        seq: item.seq,
        noteLabel: retry === undefined
          ? '重试'
          : maxRetries === undefined
            ? `重试 ${retry}`
            : `重试 ${retry}/${maxRetries}`,
        noteStatus: 'error',
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
      return
    }
    if (item.kind === 'user') {
      if (isInjectedContext(text)) return
      result.push({
        key,
        role: 'user',
        text,
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
      })
      return
    }
    if (item.kind === 'assistant') {
      const previous = result[result.length - 1]
      if (previous?.role === 'assistant') {
        if (text !== '' && !previous.text.includes(text)) previous.text = `${previous.text}\n\n${text}`
        if (reasoning !== '') previous.reasoning = previous.reasoning ? `${previous.reasoning}\n\n${reasoning}` : reasoning
        const imageRefs = mergeImageRefs(previous.imageRefs, item.imageRefs)
        if (imageRefs && imageRefs.length > 0) previous.imageRefs = imageRefs
        return
      }
      result.push({
        key,
        role: 'assistant',
        text,
        ...(reasoning !== '' ? { reasoning } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
      return
    }
    if (item.kind === 'tool') {
      // 工具行不再单独铺卡片，交给每轮顶部的执行摘要；运行中的也保留，
      // 轮询刷新时能就地更新状态，不会先消失再出现。
      result.push({
        key,
        role: 'tool',
        text,
        seq: item.seq,
        toolLabel: TOOL_LABELS[item.toolName || ''] ?? item.toolName ?? '工具调用',
        toolMeta: toolArgumentOf(item),
        toolStatus: item.status === 'error' ? 'error' : item.status === 'ok' ? 'ok' : 'running',
        ...(typeof item.arguments === 'string' && item.arguments !== '' ? { toolCommand: item.arguments } : {}),
        ...(typeof item.result === 'string' && item.result !== '' ? { toolResult: item.result } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
      })
      return
    }
    if (item.kind === 'changes') {
      result.push({ key, role: 'note', text: '', seq: item.seq, ...(typeof item.seq === 'number' ? { changesSeq: item.seq } : {}) })
      return
    }
    if (item.kind === 'approval') {
      result.push({
        key,
        role: 'note',
        text: `等待桌面端审批：${text}`,
        seq: item.seq,
        ...(typeof item.time === 'number' ? { time: item.time } : {}),
      })
    }
  })
  return result
}

export function mergeAdjacentAssistants(items: ChatTimelineItem[]): ChatTimelineItem[] {
  const merged: ChatTimelineItem[] = []
  for (const item of items) {
    const previous = merged[merged.length - 1]
    if (item.role === 'assistant' && previous?.role === 'assistant') {
      if (item.text !== '' && !previous.text.includes(item.text)) previous.text = `${previous.text}\n\n${item.text}`
      if (item.reasoning) previous.reasoning = previous.reasoning ? `${previous.reasoning}\n\n${item.reasoning}` : item.reasoning
      const imageRefs = mergeImageRefs(previous.imageRefs, item.imageRefs)
      if (imageRefs && imageRefs.length > 0) previous.imageRefs = imageRefs
      continue
    }
    merged.push(item)
  }
  return merged
}

/** 只按「用户消息」切轮次：思考、工具调用、提示条再多，也不该被当成"还有更早历史"。 */
export function limitToLastTurns(
  items: ChatTimelineItem[],
  turns: number,
): { kept: ChatTimelineItem[]; hasEarlier: boolean } {
  const userIndexes: number[] = []
  items.forEach((item, index) => {
    if (item.role === 'user') userIndexes.push(index)
  })
  if (userIndexes.length <= turns) return { kept: items, hasEarlier: false }
  return { kept: items.slice(userIndexes[userIndexes.length - turns]), hasEarlier: true }
}