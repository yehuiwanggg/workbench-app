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
  method: string
  data?: Record<string, unknown>
  success: (response: { statusCode: number; data: unknown }) => void
}

let calls: CapturedRequest[] = []
let responder: (call: CapturedRequest) => void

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
      responder(options)
    },
  })
  storage.set('workbench.session.v1', {
    serverUrl: 'http://192.168.1.10:8790',
    account,
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
  })
})

describe('工作台接口', () => {
  it('免码绑定走工作台 bind 路径，并带上设备公钥', async () => {
    responder = (call) => {
      call.success({
        statusCode: 200,
        data: {
          pairingGrant: 'grant-token',
          grantExpiresIn: 120,
          workbench: { id: 'wb/1', name: 'PC', gatewayUrl: null, relayGatewayUrl: null },
          device: { id: 'dev_1', name: 'Pixel' },
          scopes: ['sessions:read'],
        },
      })
    }
    const { bindWorkbench } = await import('../workbenches')
    const devicePublicKey = { kty: 'EC' as const, crv: 'P-256' as const, x: 'x', y: 'y' }
    const result = await bindWorkbench({ workbenchId: 'wb/1', deviceName: 'Pixel', devicePublicKey })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('http://192.168.1.10:8790/cp/v1/workbenches/wb%2F1/bind')
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.data).toEqual({ deviceName: 'Pixel', devicePublicKey })
    expect(result.pairingGrant).toBe('grant-token')
  })

  it('工作台列表返回账号下所有工作台（用于发现未绑定的电脑）', async () => {
    responder = (call) => {
      call.success({
        statusCode: 200,
        data: {
          workbenches: [
            { id: 'wb_1', name: '书房', online: true, version: '0.1.16', gatewayUrl: null, lastSeenAt: null, createdAt: '' },
            { id: 'wb_2', name: '公司', online: false, version: null, gatewayUrl: null, lastSeenAt: null, createdAt: '' },
          ],
        },
      })
    }
    const { listWorkbenches } = await import('../workbenches')
    const list = await listWorkbenches()
    expect(list.map((item) => item.name)).toEqual(['书房', '公司'])
    expect(calls[0]!.url).toBe('http://192.168.1.10:8790/cp/v1/workbenches')
  })
})