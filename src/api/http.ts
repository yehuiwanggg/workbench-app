import type { ApiErrorBody, SessionPayload } from '@/types/control-plane'
import { clearAuth, getSession, saveAuth, sessionGeneration } from '@/services/token-store'

/** 控制面请求的最长等待时间：工作台重连时服务端可能短暂无响应，不能让请求一直挂着。 */
const REQUEST_TIMEOUT_MS = 12_000
/** 幂等请求失败后的重试间隔（加抖动，避免并发请求同时重试再次撞上限流窗口）。 */
const RETRY_DELAY_MIN_MS = 400
const RETRY_DELAY_MAX_MS = 600
/** 0 表示网络层失败；其余是限流或网关/服务端临时不可用，幂等请求值得再试一次。 */
const RETRYABLE_STATUS_CODES = new Set([0, 429, 502, 503, 504])

/**
 * 登录、刷新、注册、登出等鉴权接口会改变服务端状态、重复计数或触发风控，
 * 即使调用方显式声明 retryable 也不能自动重试。
 */
const NON_RETRYABLE_AUTH_PATHS = [
  '/cp/v1/auth/login',
  '/cp/v1/auth/refresh',
  '/cp/v1/auth/register',
  '/cp/v1/auth/logout',
]

export type RequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** 重试判定只依赖路径、方法和显式标记，单测可以直接构造。 */
export interface RetryRequestOptions {
  path: string
  method?: RequestMethod
  /** 非 GET 请求只有在显式声明可安全重试后才会自动重试。 */
  retryable?: boolean
}

export interface RequestOptions extends RetryRequestOptions {
  body?: Record<string, unknown>
  auth?: boolean
  /** 内部刷新令牌时跳过自动刷新，避免递归。 */
  skipRefresh?: boolean
}

export class ApiError extends Error {
  readonly code: string
  readonly statusCode: number
  readonly retryable: boolean
  readonly requestId: string
  readonly details?: unknown

  constructor(statusCode: number, body: ApiErrorBody['error']) {
    // 服务端的参数校验错误通常统一返回「请求参数不合法」，真正的字段原因在 details 里；
    // 直接展示统一文案用户不知道哪里填错了，因此优先用第一条字段级提示。
    const detail = Array.isArray(body.details)
      ? body.details.find(
          (item): item is { message: string } =>
            Boolean(item) && typeof item === 'object' && typeof (item as { message?: unknown }).message === 'string',
        )?.message
      : undefined
    const message = body.message === '请求参数不合法' && detail ? detail : body.message
    super(message)
    this.name = 'ApiError'
    this.code = body.code
    this.statusCode = statusCode
    this.retryable = body.retryable
    this.requestId = body.requestId
    this.details = body.details
  }
}

function isAuthEndpoint(path: string): boolean {
  const pathname = path.split('?')[0] ?? ''
  return NON_RETRYABLE_AUTH_PATHS.some(
    (authPath) => pathname === authPath || pathname.startsWith(`${authPath}/`),
  )
}

/**
 * 判断一次失败是否值得原样重试一次。
 * 只有幂等请求参与：GET 天然幂等，其他方法要靠 retryable 显式声明；
 * 鉴权接口与 4xx 业务错误不重试，避免重复提交或掩盖真实错误。
 */
export function shouldRetryRequest(error: unknown, options: RetryRequestOptions): boolean {
  const method = options.method ?? 'GET'
  if (method !== 'GET' && options.retryable !== true) return false
  if (isAuthEndpoint(options.path)) return false
  if (!(error instanceof ApiError)) return false
  return RETRYABLE_STATUS_CODES.has(error.statusCode)
}

function retryDelayMs(): number {
  return RETRY_DELAY_MIN_MS + Math.floor(Math.random() * (RETRY_DELAY_MAX_MS - RETRY_DELAY_MIN_MS + 1))
}

function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
}

let onExpired: (() => void) | undefined

export function onSessionExpired(callback: () => void): void {
  onExpired = callback
}

let refreshing: { token: string; task: Promise<boolean> } | null = null

function rawRequest<T>(options: RequestOptions, token: string): Promise<T> {
  const serverUrl = getSession().serverUrl.replace(/\/+$/, '')
  if (!serverUrl) {
    return Promise.reject(
      new ApiError(0, {
        code: 'server_not_configured',
        message: '当前安装包未配置控制面地址，请联系管理员重新打包',
        retryable: false,
        requestId: '',
      }),
    )
  }
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${serverUrl}${options.path}`,
      // uni 的类型声明没有 PATCH（运行时支持），这里显式收窄给类型检查。
      method: (options.method ?? 'GET') as 'GET' | 'POST' | 'PUT' | 'DELETE' | 'OPTIONS' | 'HEAD' | 'TRACE' | 'CONNECT',
      data: options.body,
      timeout: REQUEST_TIMEOUT_MS,
      header: {
        // 没有 body 的请求（DELETE 等）不能带 content-type: application/json：
        // 控制面会按 JSON 解析空 body 并拒绝，删除工作台/设备就会直接失败。
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      success: (response) => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve((response.data ?? null) as T)
          return
        }
        const payload = response.data as ApiErrorBody | string | undefined
        if (payload && typeof payload === 'object' && 'error' in payload) {
          reject(new ApiError(response.statusCode, payload.error))
          return
        }
        reject(
          new ApiError(response.statusCode, {
            code: 'unexpected_response',
            message: '服务返回了无法识别的结果',
            retryable: true,
            requestId: '',
          }),
        )
      },
      fail: () => {
        reject(
          new ApiError(0, {
            code: 'network_error',
            // uni.request 的 errMsg 往往是 request:fail 这类底层文本，直接展示用户看不懂；
            // 统一换成可行动的中文提示，原始信息仍由 code 保留给日志排查。
            message: '无法连接服务器，请检查手机网络后重试',
            retryable: true,
            requestId: '',
          }),
        )
      },
    })
  })
}

/** 幂等请求失败时自动重试一次；重试仍失败则抛出首次错误，保持对外文案稳定。 */
async function requestWithRetry<T>(options: RequestOptions, token: string): Promise<T> {
  const owner = sessionGeneration()
  try {
    return await rawRequest<T>(options, token)
  } catch (error) {
    if (!shouldRetryRequest(error, options)) throw error
    await delay(retryDelayMs())
    if (owner !== sessionGeneration()) throw error
    try {
      // 等待期间可能刚好完成了令牌刷新，重试前重新读取一次，避免继续用旧令牌。
      const retryToken = options.auth === false ? '' : getSession().accessToken
      return await rawRequest<T>(options, retryToken)
    } catch {
      throw error
    }
  }
}

async function refreshAccessToken(): Promise<boolean> {
  const { refreshToken } = getSession()
  if (!refreshToken) return false
  try {
    const payload = await rawRequest<SessionPayload>(
      { path: '/cp/v1/auth/refresh', method: 'POST', body: { refreshToken } },
      '',
    )
    if (refreshToken !== getSession().refreshToken) return false
    saveAuth({
      account: payload.user,
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
    })
    return true
  } catch (error) {
    if (refreshToken !== getSession().refreshToken) return false
    if (!(error instanceof ApiError) || ![401, 403].includes(error.statusCode)) throw error
    clearAuth()
    onExpired?.()
    return false
  }
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const owner = sessionGeneration()
  const auth = options.auth !== false
  const token = auth ? getSession().accessToken : ''
  try {
    return await requestWithRetry<T>(options, token)
  } catch (error) {
    if (
      auth &&
      !options.skipRefresh &&
      error instanceof ApiError &&
      error.statusCode === 401
    ) {
      if (owner !== sessionGeneration()) throw error
      const current = getSession()
      if (current.accessToken === token) {
        if (refreshing?.token !== current.refreshToken) {
          const task = refreshAccessToken().finally(() => {
            if (refreshing?.task === task) refreshing = null
          })
          refreshing = { token: current.refreshToken, task }
        }
        if (!(await refreshing.task)) throw error
      }
      if (owner === sessionGeneration()) {
        return requestWithRetry<T>(options, getSession().accessToken)
      }
    }
    throw error
  }
}
