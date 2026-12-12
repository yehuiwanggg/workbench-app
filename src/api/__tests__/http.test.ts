import { beforeEach, describe, expect, it, vi } from 'vitest'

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
}

let calls: CapturedRequest[] = []
let responder: (call: CapturedRequest, index: number) => void

beforeEach(() => {
  storage.clear()
  calls = []
  vi.resetModules()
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

function json(statusCode: number, data: unknown) {
  return { statusCode, data }
}

describe('控制面请求', () => {
  it('401 时用刷新令牌换新令牌并重放请求', async () => {
    responder = (call, index) => {
      if (index === 0) {
        call.success(
          json(401, {
            error: {
              code: 'token_expired',
              message: '登录已过期',
              retryable: false,
              requestId: 'req_1',
            },
          }),
        )
        return
      }
      if (index === 1) {
        expect(call.url).toBe('http://192.168.1.10:8790/cp/v1/auth/refresh')
        call.success(
          json(200, {
            user: account,
            accessToken: 'access-new',
            refreshToken: 'refresh-new',
            expiresIn: 900,
          }),
        )
        return
      }
      expect(call.header.authorization).toBe('Bearer access-new')
      call.success(json(200, { workbenches: [] }))
    }

    const { request } = await import('../http')
    const result = await request<{ workbenches: [] }>({ path: '/cp/v1/workbenches' })

    expect(result.workbenches).toEqual([])
    expect(calls).toHaveLength(3)
    expect((storage.get('workbench.session.v1') as { accessToken: string }).accessToken).toBe('access-new')
  })

  it('参数校验错误优先展示字段级提示', async () => {
    responder = (call) => {
      call.success(
        json(400, {
          error: {
            code: 'invalid_request',
            message: '请求参数不合法',
            retryable: false,
            requestId: 'req_2',
            details: [{ path: ['password'], message: '密码至少 8 个字符' }],
          },
        }),
      )
    }

    const { request } = await import('../http')
    await expect(
      request({ path: '/cp/v1/auth/login', method: 'POST', body: { username: 'tester', password: '123' }, auth: false }),
    ).rejects.toThrow('密码至少 8 个字符')
  })

  it('刷新失败时清除登录态并抛出 401', async () => {
    responder = (call) => {
      call.success(
        json(401, {
          error: {
            code: 'token_expired',
            message: '登录已过期',
            retryable: false,
            requestId: 'req_1',
          },
        }),
      )
    }

    const { request, ApiError } = await import('../http')
    await expect(request({ path: '/cp/v1/workbenches' })).rejects.toBeInstanceOf(ApiError)
    expect(storage.has('workbench.session.v1')).toBe(false)
  })
})
