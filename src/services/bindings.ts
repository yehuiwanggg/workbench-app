/** 绑定按账号和服务器隔离，手机仅通过目标工作台的中继访问。 */
import { accountStorageKey, getServerUrl, isSignedIn } from './token-store'
import { parseHttpUrl } from '@/utils/http-url'

const BINDINGS_KEY = 'workbench.bindings.v2'
const CURRENT_KEY = 'workbench.current-binding.v2'

export interface WorkbenchBinding {
  id: string
  name: string
  gatewayUrl: string
  relayGatewayUrl?: string
  deviceToken: string
  deviceId: string
  pairedAt: string
}

export interface DeviceSessionGrant {
  deviceId: string
  deviceToken: string
  workbenchId: string
}

function read<T>(key: string): T | null {
  try {
    const value = uni.getStorageSync(accountStorageKey(key))
    return value ? (value as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
  if (!isSignedIn()) return
  key = accountStorageKey(key)
  try {
    if (value === null || value === undefined) uni.removeStorageSync(key)
    else uni.setStorageSync(key, value)
  } catch {
    // 存储写失败说明配额或隐私限制异常，读路径还能退回空列表。
  }
}

/** 控制面回的可能是裸地址或带路径的地址，统一成带 /remote-gateway 的形式。 */
export function normalizeGatewayUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (trimmed === '') return ''
  const parsed = parseHttpUrl(trimmed)
  if (!parsed) return ''
  // 公网明文 HTTP 只允许控制面自己的网关主机（现有单机部署在同一 IP 的 8792）；
  // 其他公网地址必须 HTTPS，避免配对响应把设备令牌引导到任意明文主机。
  if (parsed.protocol === 'http' && !isPrivateGatewayHost(parsed.hostname)) {
    const control = parseHttpUrl(getServerUrl())
    if (!control || parsed.hostname !== control.hostname) return ''
  }
  return trimmed.endsWith('/remote-gateway') ? trimmed : `${trimmed}/remote-gateway`
}

export function relayUrlFor(id: string): string {
  const server = getServerUrl().replace(/\/+$/, '')
  if (!parseHttpUrl(server) || !/^[A-Za-z0-9_-]+$/.test(id)) return ''
  return `${server}/cp/v1/gateway/${encodeURIComponent(id)}/remote-gateway`
}

export function listBindings(): WorkbenchBinding[] {
  if (!isSignedIn()) return []
  const list = read<WorkbenchBinding[]>(BINDINGS_KEY)
  if (!Array.isArray(list)) return []
  const valid = list.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      relayUrlFor(item.id) !== '' &&
      typeof item.deviceToken === 'string' &&
      item.deviceToken !== '',
  )
  // 首次读取即迁移，避免从会话页冷启动时仍向旧共享入口发送令牌。
  let changed = false
  const migrated = valid.map((item) => {
    const url = relayUrlFor(item.id)
    if (item.gatewayUrl === url && item.relayGatewayUrl === url) return item
    changed = true
    return { ...item, gatewayUrl: url, relayGatewayUrl: url }
  })
  if (changed) write(BINDINGS_KEY, migrated)
  return migrated
}

export function currentBinding(): WorkbenchBinding | null {
  const bindings = listBindings()
  if (bindings.length === 0) return null
  const currentId = read<string>(CURRENT_KEY)
  return bindings.find((item) => item.id === currentId) ?? bindings[0]!
}

export function setCurrentBinding(id: string): void {
  const exists = listBindings().some((item) => item.id === id)
  if (exists) write(CURRENT_KEY, id)
}

/** 同一台工作台重复配对时覆盖旧令牌，避免出现两条相同记录。 */
export function upsertBinding(binding: WorkbenchBinding): void {
  const next = listBindings().filter((item) => item.id !== binding.id)
  next.unshift(binding)
  write(BINDINGS_KEY, next)
  write(CURRENT_KEY, binding.id)
}

export function removeBinding(id: string): void {
  const next = listBindings().filter((item) => item.id !== id)
  write(BINDINGS_KEY, next.length > 0 ? next : null)
  const current = read<string>(CURRENT_KEY)
  if (current === id) write(CURRENT_KEY, next[0]?.id ?? null)
}

export function clearBindings(): void {
  write(BINDINGS_KEY, null)
  write(CURRENT_KEY, null)
}

/** 局域网/回环地址不能在手机蜂窝网络下直接访问，配对时尝试控制面的公网网关。 */
function isPrivateGatewayHost(host: string): boolean {
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true
  if (/^10\./.test(host) || /^192\.168\./.test(host)) return true
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true
  return /^169\.254\./.test(host)
}

function requestDeviceToken(base: string, input: {
  pairingGrant: string
  deviceName: string
}): Promise<DeviceSessionGrant> {
  return new Promise<DeviceSessionGrant>((resolve, reject) => {
    uni.request({
      url: `${base}/device-session`,
      method: 'POST',
      data: { name: input.deviceName },
      timeout: 15_000,
      header: {
        'content-type': 'application/json',
        authorization: `Bearer ${input.pairingGrant}`,
      },
      success: (response) => {
        const payload = response.data as
          | (DeviceSessionGrant & { ok?: boolean })
          | { error?: { message?: string } }
          | null
        if (response.statusCode >= 200 && response.statusCode < 300 && payload && 'deviceToken' in payload) {
          resolve(payload)
          return
        }
        const message =
          payload && 'error' in payload && payload.error?.message
            ? payload.error.message
            : '换取设备令牌失败，请重新连接工作台'
        reject(new Error(message))
      },
      fail: (error) => {
        reject(
          new Error(
            /request:fail|timeout|network/i.test(error.errMsg ?? '')
              ? '连不上这台工作台的网关，请确认电脑端在运行'
              : error.errMsg || '连不上这台工作台的网关',
          ),
        )
      },
    })
  })
}

/** 只向当前控制面的目标中继兑换，禁止将凭证发往旧共享入口。 */
export async function exchangeDeviceToken(input: {
  workbenchId: string
  pairingGrant: string
  deviceName: string
}): Promise<DeviceSessionGrant> {
  const base = relayUrlFor(input.workbenchId)
  if (!base) throw new Error('工作台中继地址无效')
  const grant = await requestDeviceToken(base, input)
  if (grant.workbenchId !== input.workbenchId || !grant.deviceToken || !grant.deviceId) {
    throw new Error('设备授权与目标工作台不匹配，请重新连接')
  }
  return grant
}
