import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, shouldRetryRequest } from '../http'

function apiError(statusCode: number, code = 'request_failed'): ApiError {
  return new ApiError(statusCode, {
    code,
    message: '请求失败',
    retryable: statusCode === 0,
    requestId: '',
  })
}

function errorBody(code: string, message: string) {
  return { error: { code, message, retryable: true, requestId: '' } }
}

describe('shouldRetryRequest 重试策略', () => {
  it('网络错误、429、5xx 对 GET 请求可重试', () => {
    const get = { path: '/cp/v1/apps/__UNI__99DA4AF/releases/latest?platform=android' }
    expect(shouldRetryRequest(apiError(0, 'network_error'), get)).toBe(true)
    expect(shouldRetryRequest(apiError(429, 'rate_limited'), get)).toBe(true)
    expect(shouldRetryRequest(apiError(502, 'bad_gateway'), get)).toBe(true)
    expect(shouldRetryRequest(apiError(503, 'unavailable'), get)).toBe(true)
    expect(shouldRetryRequest(apiError(504, 'gateway_timeout'), get)).toBe(true)
  })

  it('登录、刷新令牌、注册等鉴权请求不重试', () => {
    expect(shouldRetryRequest(apiError(0, 'network_error'), { path: '/cp/v1/auth/login', method: 'POST' })).toBe(
      false,
    )
    expect(
      shouldRetryRequest(apiError(0, 'network_error'), { path: '/cp/v1/auth/refresh', method: 'POST' }),
    ).toBe(false)
    expect(
      shouldRetryRequest(apiError(0, 'network_error'), { path: '/cp/v1/auth/register', method: 'POST' }),
    ).toBe(false)
    // 即使调用方误标了 retryable，鉴权接口也不能重复提交。
    expect(
      shouldRetryRequest(apiError(503, 'unavailable'), {
        path: '/cp/v1/auth/refresh?source=retry',
        method: 'POST',
        retryable: true,
      }),
    ).toBe(false)
  })

  it('成功响应和非临时性 4xx 不重试', () => {
    const get = { path: '/cp/v1/workbenches' }
    expect(shouldRetryRequest(apiError(200), get)).toBe(false)
    expect(shouldRetryRequest(apiError(400, 'invalid_request'), get)).toBe(false)
    expect(shouldRetryRequest(apiError(401, 'token_expired'), get)).toBe(false)
    expect(shouldRetryRequest(apiError(404, 'not_found'), get)).toBe(false)
  })

  it('非 GET 请求默认不重试，显式声明 retryable 后才可重试', () => {
    expect(shouldRetryRequest(apiError(503, 'unavailable'), { path: '/cp/v1/pair/confirm', method: 'POST' })).toBe(
      false,
    )
    expect(
      shouldRetryRequest(apiError(503, 'unavailable'), {
        path: '/cp/v1/pair/confirm',
        method: 'PUT',
        retryable: true,
      }),
    ).toBe(true)
  })

  it('非 ApiError 的失败不重试', () => {
    expect(shouldRetryRequest(new Error('boom'), { path: '/cp/v1/workbenches' })).toBe(false)
    expect(shouldRetryRequest(undefined, { path: '/cp/v1/workbenches' })).toBe(false)
  })
})

const storage = new Map<string, unknown>()
const account = {
  id: 'usr_1',
  username: 'tester',
  displayName: 'Tester',
  instanceRole: 'admin',
  personalOrgId: 'org_1',
}

interface CapturedRequest {
  url: string
  header: Record<string, string>
  success: (response: { statusCode: number; data: unknown }) => void
  fail: (error: { errMsg: string }) => void
}

let calls: CapturedRequest[] = []
let responder: (call: CapturedRequest, index: number) => void

describe('request 自动重试一次', () => {
  beforeEach(() => {
    storage.clear()
    calls = []
    vi.resetModules()
    vi.useFakeTimers()
    vi.stubGlobal('uni', {
      getStorageSync: (key: string) => storage.get(key) ?? '',
      setStorageSync: (key: string, value: unknown) => storage.set(key, value),
      removeStorageSync: (key: string) => storage.delete(key),
      request: (options: CapturedRequest) => {
        calls.push(options)
        responder(options, calls.length - 1)
      },
    })
    storage.set('workbench.session.v1', {
      serverUrl: 'http://192.168.1.10:8790',
      account,
      accessToken: 'access-old',
      refreshToken: 'refresh-old',
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function flushRetryDelay(): Promise<void> {
    // 第一次 advance 把首次失败推进到重试等待，第二次让 400–600ms 的定时器到期。
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(600)
  }

  it('GET 遇到 503 自动重试一次并返回重试结果', async () => {
    responder = (call, index) => {
      if (index === 0) {
        call.success({ statusCode: 503, data: errorBody('unavailable', '服务暂时不可用') })
        return
      }
      call.success({ statusCode: 200, data: { workbenches: [] } })
    }

    const { request } = await import('../http')
    const pending = request<{ workbenches: [] }>({ path: '/cp/v1/workbenches' })
    await flushRetryDelay()

    await expect(pending).resolves.toEqual({ workbenches: [] })
    expect(calls).toHaveLength(2)
  })

  it('网络错误自动重试一次', async () => {
    responder = (call, index) => {
      if (index === 0) {
        call.fail({ errMsg: 'request:fail timeout' })
        return
      }
      call.success({ statusCode: 200, data: { ok: true } })
    }

    const { request } = await import('../http')
    const pending = request<{ ok: boolean }>({ path: '/cp/v1/workbenches' })
    await flushRetryDelay()

    await expect(pending).resolves.toEqual({ ok: true })
    expect(calls).toHaveLength(2)
  })

  it('重试仍失败时抛首次 ApiError', async () => {
    responder = (call, index) => {
      call.success({
        statusCode: 503,
        data: errorBody('unavailable', index === 0 ? '首次失败' : '重试失败'),
      })
    }

    const { request } = await import('../http')
    const assertion = expect(request({ path: '/cp/v1/workbenches' })).rejects.toThrow('首次失败')
    await flushRetryDelay()
    await assertion

    expect(calls).toHaveLength(2)
  })

  it('登录 POST 失败不重试', async () => {
    responder = (call) => {
      call.success({ statusCode: 503, data: errorBody('unavailable', '服务暂时不可用') })
    }

    const { request, ApiError: FreshApiError } = await import('../http')
    await expect(
      request({ path: '/cp/v1/auth/login', method: 'POST', body: { username: 'tester' }, auth: false }),
    ).rejects.toBeInstanceOf(FreshApiError)

    expect(calls).toHaveLength(1)
  })
})