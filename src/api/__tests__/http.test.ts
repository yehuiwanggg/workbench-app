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

it('刷新遇到 503 保留登录，下一次请求可以恢复', async () => {
  responder = (call, index) => call.success(json(index === 0 ? 401 : 503, {}))
  const { request } = await import('../http')
  await expect(request({ path: '/cp/v1/me' })).rejects.toMatchObject({ statusCode: 503 })
  expect(storage.get('workbench.session.v1')).toMatchObject({ refreshToken: 'refresh-old' })
})

it('旧账号的刷新响应不能覆盖新账号', async () => {
  const store = await import('@/services/token-store')
  const { request } = await import('../http')
  responder = (call, index) => {
    if (!index) return call.success(json(401, {}))
    store.clearAuth()
    store.saveAuth({ account: { ...account, id: 'other' }, accessToken: 'b', refreshToken: 'next' })
    call.success(json(200, { user: account, accessToken: 'stale', refreshToken: 'old' }))
  }
  await expect(request({ path: '/cp/v1/me' })).rejects.toMatchObject({ statusCode: 401 })
  expect(store.getSession().accessToken).toBe('b')
  expect(calls).toHaveLength(2)
})

it('绑定只在同一服务器同一账号下恢复，旧版无归属绑定不可见', async () => {
  const store = await import('@/services/token-store')
  const { upsertBinding, currentBinding } = await import('@/services/bindings')
  const binding = { id: 'wb', name: 'PC', gatewayUrl: 'http://localhost', deviceId: 'phone', deviceToken: 'a', pairedAt: '' }
  storage.set('workbench.bindings.v2', [binding])
  expect(currentBinding()).toBeNull()
  upsertBinding(binding)
  store.clearAuth()
  expect(currentBinding()).toBeNull()
  const signIn = (id: string) => store.saveAuth({ account: { ...account, id }, accessToken: 'x', refreshToken: 'y' })
  signIn('other')
  expect(currentBinding()).toBeNull()
  store.clearAuth()
  signIn(account.id)
  expect(currentBinding()).toEqual(binding)
  store.saveServerUrl('https://other.example')
  signIn(account.id)
  expect(currentBinding()).toBeNull()
})
