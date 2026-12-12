import { currentBinding, normalizeGatewayUrl, type WorkbenchBinding } from '@/services/bindings'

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
  model: { provider: string; model: string } | null
  permission?: string | null
}

export interface GatewayModelOption {
  provider: string
  providerName: string
  model: string
  name: string
}

export interface GatewayPermissionOption {
  value: string
  name: string
  description?: string
}

export interface GatewayTimelineItem {
  seq?: number
  time?: number
  type: string
  kind: 'user' | 'assistant' | 'approval' | 'status' | 'tool'
  text: string
  status?: string
  images?: number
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
}

export interface GatewayHealth {
  ok: boolean
  gateway: string
  workbench: { id: string; name: string; platform: string }
  bridge: { available: boolean; health?: { version?: string }; error?: string }
}

interface RequestOptions {
  path: string
  method?: 'GET' | 'POST'
  body?: Record<string, unknown>
}

/** 所有工作台请求都打到当前绑定的那台机器；没有绑定就不发请求。 */
export function gatewayBaseUrl(binding: WorkbenchBinding | null = currentBinding()): string {
  return binding ? normalizeGatewayUrl(binding.gatewayUrl) : ''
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
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${gatewayBaseUrl(binding)}${options.path}`,
      method: options.method ?? 'GET',
      data: options.body,
      timeout: 15_000,
      header: {
        'content-type': 'application/json',
        authorization: `Bearer ${binding.deviceToken}`,
      },
      success: (response) => {
        const payload = response.data as { ok?: boolean; error?: { code?: string; message?: string } } | null
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(payload as T)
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
  return request<GatewayHealth>({ path: '/health' })
}

/** 工作台列表要同时探测多台机器，允许显式指定绑定。 */
export function getGatewayHealthFor(binding: WorkbenchBinding): Promise<GatewayHealth> {
  return request<GatewayHealth>({ path: '/health' }, binding)
}

export async function listGatewaySessions(): Promise<GatewaySession[]> {
  const result = await request<{ ok: boolean; items: GatewaySession[] }>({ path: '/sessions' })
  return Array.isArray(result.items) ? result.items : []
}

export function createGatewaySession(workspaceId?: string): Promise<{
  ok: boolean
  session?: { id: string }
  id?: string
  sessionId?: string
}> {
  return request({ path: '/sessions', method: 'POST', body: workspaceId ? { workspaceId } : {} })
}

export async function getGatewaySessionState(sessionId: string): Promise<{ ok: boolean; sessionId: string } & GatewaySessionState> {
  const result = await request<{ ok: boolean; state?: GatewaySessionState } & GatewaySessionState>({
    path: `/sessions/${encodeURIComponent(sessionId)}/state`,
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
  return request({ path: `/sessions/${encodeURIComponent(sessionId)}/timeline?${query.join('&')}` })
}

export function promptGatewaySession(sessionId: string, text: string): Promise<{ ok: boolean; accepted: boolean; requestId: string }> {
  return request({
    path: `/sessions/${encodeURIComponent(sessionId)}/prompt`,
    method: 'POST',
    body: { content: [{ type: 'text', text }], mode: 'queue' },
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
      groups: Array<{ id: string; name: string; models: Array<{ id: string; name: string }> }>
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
  })
}

/** 会话页处于前台时由手机接管提问；没有该路由的旧网关会直接忽略。 */
export async function setGatewayMode(mode: 'bridge' | 'passthrough'): Promise<void> {
  try {
    await request({ path: '/mode', method: 'POST', body: { mode } })
  } catch (error) {
    if (error instanceof GatewayError && error.statusCode === 404) return
    throw error
  }
}
