/**
 * 手机与工作台的绑定关系。
 *
 * 配对成功后控制面会返回这台工作台的网关地址和一枚 2 分钟有效的 pairingGrant；
 * App 立刻用它去网关换取长期设备令牌。之后会话、项目、模型等所有请求都只带
 * 这台工作台的地址和设备令牌，不再依赖控制面是否在线，也不需要用户手填令牌。
 */
const BINDINGS_KEY = 'workbench.bindings.v2'
const CURRENT_KEY = 'workbench.current-binding.v2'

export interface WorkbenchBinding {
  id: string
  name: string
  /** 完整网关地址，已带 /remote-gateway。 */
  gatewayUrl: string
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
    const value = uni.getStorageSync(key)
    return value ? (value as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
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
  return trimmed.endsWith('/remote-gateway') ? trimmed : `${trimmed}/remote-gateway`
}

export function listBindings(): WorkbenchBinding[] {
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

/** 用配对凭证换取设备令牌；失败时把网关返回的错误原样抛给页面展示。 */
export function exchangeDeviceToken(input: {
  gatewayUrl: string
  pairingGrant: string
  deviceName: string
}): Promise<DeviceSessionGrant> {
  const base = normalizeGatewayUrl(input.gatewayUrl)
  if (base === '') return Promise.reject(new Error('这台工作台没有上报网关地址'))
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
          resolve(payload as DeviceSessionGrant)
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