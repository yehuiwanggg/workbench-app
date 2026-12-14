/**
 * 手机与工作台的绑定关系。
 *
 * 配对成功后控制面会返回这台工作台的网关地址和一枚 2 分钟有效的 pairingGrant；
 * App 立刻用它去网关换取长期设备令牌。之后会话、项目、模型等所有请求都只带
 * 这台工作台的地址和设备令牌，不再依赖控制面是否在线，也不需要用户手填令牌。
 */
import { accountStorageKey, getServerUrl, isSignedIn } from './token-store'

const BINDINGS_KEY = 'workbench.bindings.v2'
const CURRENT_KEY = 'workbench.current-binding.v2'

export interface WorkbenchBinding {
  id: string
  name: string
  /** 完整网关地址，已带 /remote-gateway。优先是隧道直连地址（可走 SSE）。 */
  gatewayUrl: string
  /** 控制面中继地址；隧道地址连不上时回退用，仍是轮询链路。 */
  relayGatewayUrl?: string
  deviceToken: string
  deviceId: string
  pairedAt: string
}

export interface DeviceSessionGrant {
  deviceId: string
  deviceToken: string
  workbenchId: string
  /** 实际换取成功的网关地址；局域网地址不可达时会回退到控制面的公网网关。 */
  gatewayUrl?: string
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
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    // 公网明文 HTTP 只允许控制面自己的网关主机（现有单机部署在同一 IP 的 8792）；
    // 其他公网地址必须 HTTPS，避免配对响应把设备令牌引导到任意明文主机。
    if (parsed.protocol === 'http:' && !isPrivateGatewayHost(parsed.hostname)) {
      const control = new URL(getServerUrl())
      if (parsed.hostname !== control.hostname) return ''
    }
  } catch {
    return ''
  }
  return trimmed.endsWith('/remote-gateway') ? trimmed : `${trimmed}/remote-gateway`
}

export function listBindings(): WorkbenchBinding[] {
  if (!isSignedIn()) return []
  const list = read<WorkbenchBinding[]>(BINDINGS_KEY)
  if (!Array.isArray(list)) return []
  return list.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      typeof item.gatewayUrl === 'string' &&
      typeof item.deviceToken === 'string' &&
      item.deviceToken !== '',
  )
}

export function currentBinding(): WorkbenchBinding | null {
  const bindings = listBindings()
  if (bindings.length === 0) return null
  const currentId = read<string>(CURRENT_KEY)
  return bindings.find((item) => item.id === currentId) ?? bindings[0]!
}

/**
 * 是不是控制面中继地址。
 *
 * 配对拿到的公网地址是 /cp/v1/gateway/<工作台id>/remote-gateway：请求由桌面端
 * 主动长轮询取走、执行完整包回传，中间没有流式通道。SSE 在这条链路上既拿不到增量，
 * 还会占住一条中继通道直到超时，所以会话页遇到这种地址应该退回轮询。
 */
export function isRelayGateway(gatewayUrl: string = currentBinding()?.gatewayUrl ?? ''): boolean {
  return /\/cp\/v1\/gateway\//.test(gatewayUrl)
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

function publicGatewayFallback(gatewayUrl: string): string {
  const gateway = normalizeGatewayUrl(gatewayUrl).match(/^(https?):\/\/([^/:]+)/)
  const control = getServerUrl().match(/^(https?):\/\/([^/:]+)/)
  if (!gateway || !control) return ''
  const gatewayHost = gateway[2]
  const controlHost = control[2]
  if (!isPrivateGatewayHost(gatewayHost) || isPrivateGatewayHost(controlHost)) return ''
  // 桌面端未设置公网地址时心跳只能上报局域网 IP；控制面公网网关固定在同主机的 8792。
  return `${control[1]}://${controlHost}:8792/remote-gateway`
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
          resolve({ ...payload, gatewayUrl: base })
          return
        }
        const message =
          payload && 'error' in payload && payload.error?.message
            ? payload.error.message
            : '换取设备令牌失败，请重新生成配对码'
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

/** 用配对凭证换取设备令牌；优先隧道直连地址，连不上时自动回退控制面中继。 */
export async function exchangeDeviceToken(input: {
  gatewayUrl: string
  relayGatewayUrl?: string
  pairingGrant: string
  deviceName: string
}): Promise<DeviceSessionGrant> {
  const base = normalizeGatewayUrl(input.gatewayUrl)
  if (base === '') throw new Error('这台工作台没有上报网关地址')
  const relay = input.relayGatewayUrl ? normalizeGatewayUrl(input.relayGatewayUrl) : ''
  const candidates = [base]
  if (relay && relay !== base) candidates.push(relay)
  const fallback = publicGatewayFallback(base)
  if (fallback && !candidates.includes(fallback)) candidates.push(fallback)
  let lastError: unknown = null
  for (const candidate of candidates) {
    try {
      return await requestDeviceToken(candidate, {
        pairingGrant: input.pairingGrant,
        deviceName: input.deviceName,
      })
    } catch (cause) {
      lastError = cause
    }
  }
  throw lastError instanceof Error ? lastError : new Error('连不上这台工作台的网关')
}