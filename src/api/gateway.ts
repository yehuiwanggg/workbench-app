import { currentBinding, relayUrlFor, type WorkbenchBinding } from '@/services/bindings'

export class GatewayError extends Error {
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

export interface GatewaySession {
  id: string
  title: string
  cwd: string
  running: boolean
  blank: boolean
  updatedAt: number
  /** 最后一轮回复结束的时间；桥还没算出来时缺省，客户端退回 updatedAt。 */
  lastReplyAt?: number
  model: { provider: string; model: string; reasoningEffort?: string } | null
  permission?: string | null
}

/** 文件先上传换 receiptId，prompt 只携带这个轻量凭证。 */
export interface GatewayPromptAttachment {
  name: string
  receiptId: string
}

export interface GatewayReasoningOption {
  id: string
  name: string
  description?: string
}

export interface GatewayReasoningInfo {
  efforts: GatewayReasoningOption[]
  defaultEffort?: string
}

export interface GatewayModelOption {
  provider: string
  providerName: string
  model: string
  name: string
  reasoning?: GatewayReasoningInfo
}

export interface GatewayPermissionOption {
  value: string
  name: string
  description?: string
}

export interface GatewayImageRef {
  attachmentId: string
  mediaType: string
  width?: number
  height?: number
  name?: string
}

export interface GatewayTimelineItem {
  seq?: number
  time?: number
  type: string
  kind: 'user' | 'assistant' | 'approval' | 'status' | 'tool' | 'changes' | 'error' | 'retry'
  text: string
  status?: string
  /** 本轮失败/中止的错误码（QUOTA、AUTH、INTERRUPTED 等），或重试事件的失败码。 */
  code?: string
  /** llm/retry 的次序与上限；非重试事件缺省。 */
  retry?: number
  maxRetries?: number
  images?: number
  imageRefs?: GatewayImageRef[]
  /** 工具结果正文（已截断），步骤卡展开用。 */
  result?: string
  /** assistant/message 里的思考正文；与 text 分开存，避免混进回答气泡。 */
  reasoning?: string
  /** tool/call、tool/result 的工具名和调用关联，用于当前执行卡。 */
  toolName?: string
  callId?: string
  arguments?: string
  turn?: number
}

export interface GatewaySessionState {
  sessionId: string
  cursor: number
  active: boolean
  running: boolean
  queue: Array<{ id: string; placement: string; content: unknown[] }>
  pendingInput: string[]
}

export interface GatewayQuestionOption {
  label: string
  description?: string
}

export interface GatewayQuestion {
  id: string
  question: string
  detail?: string
  header?: string
  options: GatewayQuestionOption[]
  multiSelect: boolean
  intent?: Record<string, unknown>
}

export interface GatewayAnswer {
  id: string
  selected: string[]
  custom?: string
}

export interface GatewayAttention {
  id: string
  kind: 'question' | 'approval'
  sessionId: string
  toolName?: string
  callId?: string
  title: string
  detail: string
  questions: GatewayQuestion[]
  options?: Array<{ id: string; label: string; description?: string }>
  owner: 'bridge' | 'phone' | 'desktop'
  status: string
  outcome: string | null
  createdAt: number
  expiresAt: number | null
  remainingMs: number
}

export interface GatewayTimelinePage {
  ok: boolean
  sessionId: string
  cursor: number | null
  hasMore?: boolean
  items: GatewayTimelineItem[]
}

export interface GatewayTimelineOptions {
  maxMessages?: number
  beforeSeq?: number
  /** 子智能体会话要带 durable 父地址，普通会话留空。 */
  parentSessionId?: string
  mode?: 'one-shot' | 'continuable' | 'unknown'
  /** 中继离线时请求会挂到服务端排队超时；轮询用短超时，避免占着通道。 */
  timeoutMs?: number
}

export interface GatewayHealth {
  ok: boolean
  gateway: string
  workbench: { id: string; name: string; platform: string }
  bridge: { available: boolean; health?: { version?: string }; error?: string }
}

interface RequestOptions {
  path: string
  method?: 'GET' | 'POST' | 'DELETE'
  body?: Record<string, unknown>
  timeoutMs?: number
}

/** 所有工作台请求都打到当前绑定的那台机器；没有绑定就不发请求。 */
export function gatewayBaseUrl(binding: WorkbenchBinding | null = currentBinding()): string {
  return binding ? relayUrlFor(binding.id) : ''
}

function request<T>(
  options: RequestOptions,
  binding: WorkbenchBinding | null = currentBinding(),
): Promise<T> {
  if (!binding) {
    return Promise.reject(
      new GatewayError(0, { code: 'not_bound', message: '还没有配对工作台，先添加一台' }),
    )
  }
  const base = gatewayBaseUrl(binding)
  if (!base) return Promise.reject(new Error('工作台中继地址无效'))
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${base}${options.path}`,
      method: options.method ?? 'GET',
      data: options.body,
      timeout: options.timeoutMs ?? 15_000,
      header: {
        'content-type': 'application/json',
        authorization: `Bearer ${binding.deviceToken}`,
      },
      success: (response) => {
        const payload = response.data as {
          ok?: boolean
          error?: { code?: string; message?: string } | string
          message?: string
        } | null
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(payload as T)
          return
        }
        // Fastify 的 413/415 等是 {error:'Payload Too Large', message:'…'}，
        // 直接当对象取 code 会退化成通用文案；这里兼容字符串错误体。
        if (typeof payload?.error === 'string') {
          reject(new GatewayError(response.statusCode, {
            code: `http_${response.statusCode}`,
            message: payload.message || payload.error,
          }))
          return
        }
        reject(new GatewayError(response.statusCode, payload?.error ?? {}))
      },
      fail: (error) => {
        reject(new GatewayError(0, {
          code: 'gateway_unreachable',
          message: error.errMsg || '无法连接本机工作台，请确认桌面端已启动',
        }))
      },
    })
  })
}

export function getGatewayHealth(): Promise<GatewayHealth> {
  return getGatewayHealthFor(currentBinding())
}

export async function getGatewayHealthFor(binding: WorkbenchBinding | null): Promise<GatewayHealth> {
  const health = await request<GatewayHealth>({ path: '/health' }, binding)
  if (!binding || health?.workbench?.id !== binding.id) {
    throw new GatewayError(409, { code: 'workbench_mismatch', message: '工作台身份不匹配，请更新并重启电脑端' })
  }
  return health
}

export async function listGatewaySessions(): Promise<GatewaySession[]> {
  const result = await request<{ ok: boolean; items: GatewaySession[] }>({ path: '/sessions' })
  return (Array.isArray(result.items) ? result.items : []).filter((item) => item.blank !== true)
}

/** 会话底部的任务清单（DSH todo 投影）：整个列表一把替换，状态只有三种。 */
export interface GatewayTodo {
  content: string
  status: 'pending' | 'in_progress' | 'completed'
}

export async function listGatewayTodos(sessionId: string, timeoutMs?: number): Promise<GatewayTodo[]> {
  const result = await request<{ ok: boolean; todos?: GatewayTodo[] }>({
    path: `/sessions/${encodeURIComponent(sessionId)}/todos`,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  return Array.isArray(result.todos) ? result.todos : []
}

/** 会话当前目标（DSH goal 投影）：手机端只读展示「进行中的目标」。 */
export interface GatewayGoal {
  objective: string
  phase: 'active' | 'paused' | 'blocked' | 'complete' | string
  roundsStarted: number
  maxGoalRounds?: number
  blockedReason?: string
  updatedAt?: number
}

export async function getGatewayGoal(sessionId: string, timeoutMs?: number): Promise<GatewayGoal | null> {
  const result = await request<{ ok: boolean; goal?: GatewayGoal | null }>({
    path: `/sessions/${encodeURIComponent(sessionId)}/goal`,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  return result.goal ?? null
}

/** 会话可用的斜杠命令（DSH commands 注册表）。 */
export interface GatewayCommand {
  name: string
  description: string
  hint?: string
}

export async function listGatewayCommands(sessionId: string, timeoutMs?: number): Promise<GatewayCommand[]> {
  const result = await request<{ ok: boolean; commands?: GatewayCommand[] }>({
    path: `/sessions/${encodeURIComponent(sessionId)}/commands`,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  return Array.isArray(result.commands) ? result.commands : []
}

/**
 * 执行一条斜杠命令（/plan、/goal ...）。
 * 命令由 DSH 自己解析，不经过模型；失败时按普通请求异常抛出。
 */
export function executeGatewayCommand(
  sessionId: string,
  line: string,
): Promise<{ ok: boolean; accepted: boolean; commandId: string | null }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/commands`,
    method: 'POST',
    body: { line },
    timeoutMs: 60_000,
  })
}

/** 会话头部的子智能体入口：直接子代理 + 状态/耗时。 */
export interface GatewaySubagent {
  id: string
  label: string
  name: string
  mode: 'one-shot' | 'continuable' | 'unknown'
  createdAt: number
  status: 'running' | 'completed' | 'failed' | 'cancelled'
  durationMs: number
}

export async function listGatewaySubagents(sessionId: string, timeoutMs?: number): Promise<GatewaySubagent[]> {
  const result = await request<{ ok: boolean; children?: GatewaySubagent[] }>({
    path: `/sessions/${encodeURIComponent(sessionId)}/subagents`,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  return Array.isArray(result.children) ? result.children : []
}

/** 给 continuable 子智能体继续发消息；桥会校验它确实属于这个父会话。 */
export function promptGatewaySubagent(
  parentSessionId: string,
  childSessionId: string,
  text: string,
  delivery: 'queue' | 'steer' = 'queue',
): Promise<{ ok: boolean; accepted: boolean; messageId?: string | null }> {
  return request({
    path: `/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/prompt`,
    method: 'POST',
    body: { text, delivery },
    timeoutMs: 60_000,
  })
}

/** 中断子智能体，不取消父会话。 */
export function interruptGatewaySubagent(
  parentSessionId: string,
  childSessionId: string,
): Promise<{ ok: boolean; accepted: boolean }> {
  return request({
    path: `/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/interrupt`,
    method: 'POST',
    timeoutMs: 20_000,
  })
}
export type GatewayQueueAction = 'edit' | 'remove' | 'steer'

/** 编辑/删除/插队一条排队消息。 */
export function updateGatewayQueueItem(
  sessionId: string,
  itemId: string,
  input: { action: GatewayQueueAction; text?: string },
): Promise<{ ok: boolean; accepted: boolean; action: string }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`,
    method: 'POST',
    body: input,
    timeoutMs: 15_000,
  })
}

export function createGatewaySession(workspaceId?: string): Promise<{
  ok: boolean
  session?: { id: string }
  id?: string
  sessionId?: string
}> {
  return request({ path: '/sessions', method: 'POST', body: workspaceId ? { workspaceId } : {} })
}

/** “删除聊天”在 DSH 里是工作区归档，聊天记录仍保留，只是从手机和桌面列表隐藏。 */
export function archiveGatewaySession(sessionId: string): Promise<{ ok: boolean; sessionId: string; archived: boolean }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}`,
    method: 'DELETE',
  })
}

/** 重命名会话：DSH 会把自定义标题钉住，不再被自动标题覆盖。 */
export function renameGatewaySession(
  sessionId: string,
  title: string,
): Promise<{ ok: boolean; sessionId: string; title: string; seq: number }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/rename`,
    method: 'POST',
    body: { title },
  })
}

export async function getGatewaySessionState(
  sessionId: string,
  timeoutMs?: number,
): Promise<{ ok: boolean; sessionId: string } & GatewaySessionState> {
  const result = await request<{ ok: boolean; state?: GatewaySessionState } & GatewaySessionState>({
    path: `/sessions/${encodeURIComponent(sessionId)}/state`,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  // 桥接端 state 端点返回 { ok, state }，统一成页面直接可用的扁平结构。
  if (result.state) return { ok: result.ok, ...result.state }
  return result as { ok: boolean; sessionId: string } & GatewaySessionState
}

export function readGatewayTimeline(
  sessionId: string,
  options: number | GatewayTimelineOptions = 60,
): Promise<GatewayTimelinePage> {
  const maxMessages = typeof options === 'number' ? options : options.maxMessages ?? 60
  // App 端 H5 构建没有 URLSearchParams，手拼查询串，避免真机打开会话时报未定义。
  const query = [`maxMessages=${maxMessages}`]
  if (typeof options !== 'number' && Number.isSafeInteger(options.beforeSeq)) {
    query.push(`beforeSeq=${options.beforeSeq}`)
  }
  if (typeof options !== 'number' && options.parentSessionId) {
    query.push(`parent=${encodeURIComponent(options.parentSessionId)}`)
    if (options.mode) query.push(`mode=${options.mode}`)
  }
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/timeline?${query.join('&')}`,
    ...(typeof options !== 'number' && options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
  })
}

export function promptGatewaySession(
  sessionId: string,
  text: string,
  attachments: GatewayPromptAttachment[] = [],
): Promise<{ ok: boolean; accepted: boolean; requestId: string }> {
  // 文件消息把每个文件名写进文本段，时间线刷新后仍能看到附件名；
  // 桥接端识别到这段「[文件] 名称」后不会再补一条裸的 [文件]。
  const labels = attachments.map((attachment) => `[文件] ${attachment.name}`)
  const label = [text, ...labels].filter((line) => line !== '').join('\n')
  const content: Array<Record<string, string>> = [{ type: 'text', text: label }]
  for (const attachment of attachments) {
    content.push({ type: 'file', receiptId: attachment.receiptId })
  }
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/prompt`,
    method: 'POST',
    body: { content, mode: 'queue' },
    // 桥接端最长会等 30 秒拿 DSH 的受理结果，App 的默认 15 秒会先超时，
    // 让用户看到一条“超时”但其实桌面端已经受理。
    timeoutMs: 60_000,
  })
}

/** 上传文件到当前会话的 DSH 附件仓，返回 prompt 可引用的 receiptId。 */
export function uploadGatewayAttachment(
  sessionId: string,
  name: string,
  data: string,
  mediaType?: string,
): Promise<{ ok: boolean; sessionId: string; receiptId: string }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/attachments`,
    method: 'POST',
    body: { name, data, ...(mediaType ? { mediaType } : {}) },
    timeoutMs: 120_000,
  })
}

/** 停止语义 B：先中断子代理再取消父轮。 */
export function stopGatewaySession(sessionId: string): Promise<{ ok: boolean; accepted: boolean; interrupted: number }> {
  return request({ path: `/sessions/${encodeURIComponent(sessionId)}/stop`, method: 'POST' })
}

/** 下载一张附件图片（base64）：缩略图和原图共用，App 侧按 attachmentId 缓存。 */
export function getGatewayImage(
  sessionId: string,
  attachmentId: string,
): Promise<{ ok: boolean; mediaType: string; data: string }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/images/${encodeURIComponent(attachmentId)}`,
    timeoutMs: 60_000,
  })
}

/** 某一轮结束后的文件改动清单。 */
export interface GatewayChangedFile {
  path: string
  display: string
  added: number
  deleted: number
  binary?: boolean
  oversized?: boolean
}

export interface GatewayChangesSummary {
  sessionId: string
  seq: number
  turn: number
  cwd: string
  total: number
  added: number
  deleted: number
  files: GatewayChangedFile[]
}

export function getGatewayChanges(sessionId: string, seq: number): Promise<GatewayChangesSummary & { ok: boolean }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/changes/${seq}`,
    timeoutMs: 20_000,
  })
}

export interface GatewayDiffHunk {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  /** 每行以 +、- 或空格开头。 */
  lines: string[]
}

export type GatewayFileDiff =
  | {
      kind: 'text'
      path: string
      display: string
      before: boolean
      after: boolean
      hunks: GatewayDiffHunk[]
      coarse: boolean
      truncated?: boolean
    }
  | { kind: 'binary'; path: string; display: string }
  | { kind: 'oversized'; path: string; display: string }

/** 某一轮某个改动文件的前后对比（只读验收用）。 */
export function getGatewayChangesDiff(
  sessionId: string,
  seq: number,
  index: number,
): Promise<GatewayFileDiff & { ok: boolean }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/changes/${seq}/diff/${index}`,
    timeoutMs: 30_000,
  })
}
export function cancelGatewaySession(sessionId: string): Promise<{ ok: boolean; accepted: boolean }> {
  return request({ path: `/sessions/${encodeURIComponent(sessionId)}/cancel`, method: 'POST' })
}

/** 模型的展示名以 DSH 目录为准；这里把分组摊平成手机端一列可选模型。 */
export async function listGatewayModels(): Promise<GatewayModelOption[]> {
  const result = await request<{
    ok: boolean
    catalog?: {
      groups: Array<{
        id: string
        name: string
        models: Array<{ id: string; name: string; reasoning?: GatewayReasoningInfo }>
      }>
    }
  }>({ path: '/models' })
  const groups = result.catalog?.groups ?? []
  const options: GatewayModelOption[] = []
  groups.forEach((group) => {
    group.models.forEach((model) => {
      options.push({
        provider: group.id,
        providerName: group.name,
        model: model.id,
        name: model.name || model.id,
        ...(model.reasoning && Array.isArray(model.reasoning.efforts)
          ? { reasoning: model.reasoning }
          : {}),
      })
    })
  })
  return options
}

export async function getGatewayPermissionCatalog(): Promise<{
  options: GatewayPermissionOption[]
  defaultPreset: string | null
}> {
  const result = await request<{ ok: boolean; options?: GatewayPermissionOption[]; defaultPreset?: string | null }>({
    path: '/permission-presets',
  })
  return {
    options: Array.isArray(result.options) ? result.options : [],
    defaultPreset: typeof result.defaultPreset === 'string' ? result.defaultPreset : null,
  }
}

export function setGatewaySessionPermission(sessionId: string, preset: string): Promise<{
  ok: boolean
  current: string
}> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/permission`,
    method: 'POST',
    body: { preset },
  })
}

export function selectGatewaySessionModel(
  sessionId: string,
  selection: { provider: string; model: string; reasoningEffort?: string },
): Promise<{ ok: boolean; selected: { provider: string; model: string; reasoningEffort?: string } }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/model`,
    method: 'POST',
    body: selection,
  })
}

/** 手机端提问/审批的待决队列；旧网关没有这个路由时返回空，不影响会话主流程。 */
export async function listGatewayAttentions(): Promise<GatewayAttention[]> {
  try {
    const result = await request<{ ok: boolean; items?: GatewayAttention[] }>({ path: '/attentions' })
    return Array.isArray(result.items) ? result.items : []
  } catch (error) {
    if (error instanceof GatewayError && error.statusCode === 404) return []
    throw error
  }
}

export function answerGatewayAttention(
  attentionId: string,
  answers: GatewayAnswer[],
): Promise<{ ok: boolean }> {
  return request({
    path: `/attentions/${encodeURIComponent(attentionId)}/answer`,
    method: 'POST',
    body: { answers },
    // 中继链路会排队，默认 15 秒容易在桌面端还在处理时就判超时。
    timeoutMs: 30_000,
  })
}

export function decideGatewayAttention(
  attentionId: string,
  decision: 'allow' | 'reject' | 'cancel',
): Promise<{ ok: boolean; attention?: GatewayAttention }> {
  return request({
    path: `/attentions/${encodeURIComponent(attentionId)}/decide`,
    method: 'POST',
    body: { decision },
    timeoutMs: 30_000,
  })
}

/**
 * 手机前台接管提问/审批时切到 bridge，退后台时归还桌面；没有该路由的旧网关会直接忽略。
 * 显式传 binding 用于切换工作台时把旧工作台切回 passthrough，避免旧桥一直占着审批。
 */
export async function setGatewayMode(
  mode: 'bridge' | 'passthrough',
  binding: WorkbenchBinding | null = currentBinding(),
): Promise<void> {
  try {
    await request({ path: '/mode', method: 'POST', body: { mode } }, binding)
  } catch (error) {
    if (error instanceof GatewayError && error.statusCode === 404) return
    throw error
  }
}

/* ---------------- 设备页：本机开发工作台状态与操作 ---------------- */

export interface GatewayWorkbenchProject {
  id: string
  name: string
  path: string
  kind: string
  framework: string
  port: number
  command: string
}

export interface GatewayWorkbenchServer {
  id: string
  path: string
  status: string
  url: string
  port: number
  command: string
  kind: string
  framework: string
  outputLast: string
  external: boolean
  startedAt: number
  exit: unknown
}

export interface GatewayWorkbenchJob {
  id: string
  projectId: string
  name: string
  kind: string
  status: string
  phase: string
  startedAt: number
  finishedAt: number
  duration: number
  exitCode: number | null
  output: string
  artifacts: Array<{ name: string; files: number }>
}

export interface GatewayWorkbenchState {
  ok: boolean
  platform: string
  projects: GatewayWorkbenchProject[]
  servers: GatewayWorkbenchServer[]
  jobs: GatewayWorkbenchJob[]
}

export function getGatewayWorkbenchState(): Promise<GatewayWorkbenchState> {
  return request({ path: '/workbench/state', timeoutMs: 60_000 })
}

export type GatewayWorkbenchAction = 'start' | 'stop' | 'build' | 'restart'

export function gatewayWorkbenchAction(input: {
  action: GatewayWorkbenchAction
  id: string
}): Promise<{ ok: boolean; action?: string }> {
  return request({
    path: '/workbench/action',
    method: 'POST',
    body: { action: input.action, id: input.id },
    timeoutMs: 120_000,
  })
}

export interface GatewayWorkbenchLogLine {
  text?: string
  time?: number
  level?: string
  [key: string]: unknown
}

export function getGatewayWorkbenchLogs(query: {
  id: string
  from?: string
  generation?: string
  cursor?: string
}): Promise<{
  ok: boolean
  lines?: Array<string | GatewayWorkbenchLogLine>
  cursor?: number
  generation?: string
  status?: string
  total?: number
}> {
  const params = [`id=${encodeURIComponent(query.id)}`]
  if (query.from) params.push(`from=${encodeURIComponent(query.from)}`)
  if (query.generation) params.push(`generation=${encodeURIComponent(query.generation)}`)
  if (query.cursor !== undefined) params.push(`cursor=${encodeURIComponent(query.cursor)}`)
  return request({ path: `/workbench/logs?${params.join('&')}`, timeoutMs: 20_000 })
}

/** 短时预览：让桌面网关为正在运行的服务签发一次性预览地址（同一局域网可用，默认 10 分钟过期）。 */
export function openGatewayPreview(
  port: number,
  ttlSec?: number,
): Promise<{ ok: boolean; token: string; expiresAt: number; ttlSec: number; urls: string[] }> {
  return request({
    path: '/preview/open',
    method: 'POST',
    body: { port, ...(ttlSec ? { ttlSec } : {}) },
    timeoutMs: 20_000,
  })
}

/* ---------------- 定时任务 ---------------- */

export type GatewayScheduleKind = 'once' | 'interval' | 'daily' | 'weekly'

export interface GatewaySchedule {
  id: string
  sessionId: string
  title: string
  prompt: string
  kind: GatewayScheduleKind
  time?: string
  weekday?: number
  everyMinutes?: number
  runAt?: number
  nextRunAt: number | null
  enabled: boolean
  createdAt: number
  updatedAt: number
  lastRunAt: number | null
  lastStatus: 'ok' | 'error' | null
  lastError: string
}

export async function listGatewaySchedules(): Promise<GatewaySchedule[]> {
  const result = await request<{ ok: boolean; items?: GatewaySchedule[] }>({ path: '/schedules', timeoutMs: 20_000 })
  return Array.isArray(result.items) ? result.items : []
}

export function createGatewaySchedule(input: {
  sessionId: string
  title?: string
  prompt: string
  kind: GatewayScheduleKind
  time?: string
  weekday?: number
  everyMinutes?: number
  delayMinutes?: number
}): Promise<{ ok: boolean; schedule: GatewaySchedule }> {
  return request({ path: '/schedules', method: 'POST', body: input, timeoutMs: 20_000 })
}

export function updateGatewaySchedule(
  id: string,
  action: 'pause' | 'resume' | 'run',
): Promise<{ ok: boolean; schedule: GatewaySchedule }> {
  return request({
    path: `/schedules/${encodeURIComponent(id)}`,
    method: 'POST',
    body: { action },
    timeoutMs: action === 'run' ? 60_000 : 20_000,
  })
}

export function deleteGatewaySchedule(id: string): Promise<{ ok: boolean; deleted: boolean }> {
  return request({ path: `/schedules/${encodeURIComponent(id)}`, method: 'DELETE', timeoutMs: 20_000 })
}

/** 语音转写：把录音 base64 交给桌面桥，由 DSH speechToText 返回文字。 */
export function transcribeGatewaySpeech(input: {
  audio: string
  format: string
  language?: string
}): Promise<{ ok: boolean; text: string; audioSeconds?: number; inferenceSeconds?: number }> {
  return request({
    path: '/speech/transcribe',
    method: 'POST',
    body: input,
    timeoutMs: 130_000,
  })
}
