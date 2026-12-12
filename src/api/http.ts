import type { ApiErrorBody, SessionPayload } from '@/types/control-plane'
import { clearAuth, getSession, saveAuth } from '@/services/token-store'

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

interface RequestOptions {
  path: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: Record<string, unknown>
  auth?: boolean
  /** 内部刷新令牌时跳过自动刷新，避免递归。 */
  skipRefresh?: boolean
}

let refreshPromise: Promise<boolean> | null = null

function rawRequest<T>(options: RequestOptions, token: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${getSession().serverUrl.replace(/\/+$/, '')}${options.path}`,
      method: options.method ?? 'GET',
      data: options.body,
      header: {
        'content-type': 'application/json',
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

async function refreshAccessToken(): Promise<boolean> {
  const { refreshToken } = getSession()
  if (!refreshToken) return false
  try {
    const payload = await rawRequest<SessionPayload>(
      { path: '/cp/v1/auth/refresh', method: 'POST', body: { refreshToken } },
      '',
    )
    saveAuth({
      account: payload.user,
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
    })
    return true
  } catch {
    clearAuth()
    return false
  }
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const auth = options.auth !== false
  const token = auth ? getSession().accessToken : ''
  try {
    return await rawRequest<T>(options, token)
  } catch (error) {
    if (
      auth &&
      !options.skipRefresh &&
      error instanceof ApiError &&
      error.statusCode === 401
    ) {
      refreshPromise ??= refreshAccessToken().finally(() => {
        refreshPromise = null
      })
      const refreshed = await refreshPromise
      if (refreshed) {
        return rawRequest<T>(options, getSession().accessToken)
      }
    }
    throw error
  }
}
