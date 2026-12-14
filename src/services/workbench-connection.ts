import type { WorkbenchSummary } from '@/types/control-plane'
import { getGatewayHealthFor } from '@/api/gateway'
import { currentBinding, listBindings, type WorkbenchBinding } from '@/services/bindings'

export interface WorkbenchConnection {
  online: boolean
  id: string
  name: string
  error: string
}

/** 原生网络错误带 request:fail 之类的英文前缀，直接铺到界面上用户看不懂。 */
export function describeConnectionError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : ''
  if (/not_bound/.test(message)) return '还没有配对工作台，先添加一台'
  if (/request:fail|Failed to connect|timeout|network/i.test(message)) {
    return '无法连接本机工作台，请确认电脑端在运行'
  }
  return message || '无法连接本机工作台'
}

/**
 * Toast 用的错误文案：uni.request 超时/中断会带 `request:fail abort statusCode:-1 timeout`
 * 这种机器文本，公网中继慢的时候很常见，不能原样弹给用户。
 */
export function errorText(cause: unknown, fallback = '操作失败，请稍后重试'): string {
  const message = cause instanceof Error ? cause.message.trim() : ''
  if (message === '') return fallback
  if (/request:fail|statusCode:-1|timeout|abort|Failed to connect|network/i.test(message)) {
    return '网络有点慢，请稍后重试'
  }
  return message
}

/**
 * 当前绑定工作台是否可操作：网关可达只是第一层，桌面 bridge 没起来时同样建不了会话、
 * 发不了消息。会话、项目、工作台、会话详情四处统一用这个判断，
 * 避免一处显示在线、另一处显示离线。
 */
export async function checkWorkbenchConnection(): Promise<WorkbenchConnection> {
  const binding = currentBinding()
  if (!binding) {
    return { online: false, id: '', name: '', error: '还没有配对工作台，先添加一台' }
  }
  try {
    const health = await getGatewayHealthFor(binding)
    return {
      online: health.bridge.available,
      id: health.workbench.id || binding.id,
      name: binding.name,
      error: health.bridge.available ? '' : health.bridge.error || '桌面工作台没有响应',
    }
  } catch (cause) {
    return {
      online: false,
      id: binding.id,
      name: binding.name,
      error: describeConnectionError(cause),
    }
  }
}

export interface BoundWorkbenchRow {
  summary?: WorkbenchSummary
  gatewayAvailable: boolean
  binding: WorkbenchBinding
  online: boolean
  error: string
}

/**
 * 工作台页的数据只来自本机绑定：没有绑定就没有可用的工作台，
 * 也不再拿控制面列表来充数（控制面里登记过什么，跟这台手机能不能用没有关系）。
 */
export async function listBoundWorkbenches(): Promise<BoundWorkbenchRow[]> {
  const bindings = listBindings()
  const rows = await Promise.all(
    bindings.map(async (binding) => {
      try {
        const health = await getGatewayHealthFor(binding)
        return {
          binding,
          gatewayAvailable: true,
          online: health.bridge.available,
          error: health.bridge.available ? '' : health.bridge.error || '桌面工作台没有响应',
        }
      } catch (cause) {
        return { binding, gatewayAvailable: false, online: false, error: describeConnectionError(cause) }
      }
    }),
  )
  const current = currentBinding()
  // 当前绑定的机器排在最前，切过去的时候不用再找。
  return rows.sort((a, b) => {
    if (a.binding.id === current?.id) return -1
    if (b.binding.id === current?.id) return 1
    return 0
  })
}