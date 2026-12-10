import { getGatewayHealth } from '@/api/gateway'
import { listWorkbenches } from '@/api/workbenches'
import { loadPairing } from '@/services/device-identity'
import { workbenchLabel } from '@/services/workbench-alias'
import type { WorkbenchSummary } from '@/types/control-plane'

export interface WorkbenchConnection {
  online: boolean
  id: string
  name: string
  error: string
}

/** 原生网络错误带 request:fail 之类的英文前缀，直接铺到界面上用户看不懂。 */
export function describeConnectionError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : ''
  if (/request:fail|Failed to connect|timeout|network/i.test(message)) {
    return '无法连接本机工作台，请确认电脑端在运行'
  }
  return message || '无法连接本机工作台'
}

/**
 * 工作台是否可操作：网关可达只是第一层，桌面 bridge 没起来时同样建不了会话、
 * 发不了消息。会话、项目、工作台、会话详情四处统一用这个判断，
 * 避免一处显示在线、另一处显示离线。
 */
export async function checkWorkbenchConnection(): Promise<WorkbenchConnection> {
  try {
    const health = await getGatewayHealth()
    return {
      online: health.bridge.available,
      id: health.workbench.id,
      name: workbenchLabel(
        health.workbench.id,
        health.workbench.name,
        loadPairing()?.workbenchId ?? '',
      ),
      error: health.bridge.available ? '' : health.bridge.error || '桌面工作台没有响应',
    }
  } catch (cause) {
    return {
      online: false,
      id: '',
      name: '',
      error: cause instanceof Error ? cause.message : '无法连接本机工作台',
    }
  }
}
export interface WorkbenchListResult {
  items: WorkbenchSummary[]
  /** true 表示列表里只有网关报上来的本机工作台，控制面还没登记过这台机器。 */
  localOnly: boolean
}

/**
 * 工作台列表的取数口径：控制面优先，控制面为空时补上网关报上来的本机工作台。
 * 手机登录的可能是新部署的控制面，桌面还没在那边注册；这时候会话、项目都已经能用，
 * 工作台页却显示「还没有工作台」，三处状态就对不上。
 */
export async function listWorkbenchesWithGateway(): Promise<WorkbenchListResult> {
  const [remote, link] = await Promise.all([listWorkbenches(), checkWorkbenchConnection()])
  if (remote.length > 0 || !link.id) return { items: remote, localOnly: false }
  const now = new Date().toISOString()
  return {
    items: [
      {
        id: link.id,
        name: link.name,
        version: null,
        online: link.online,
        lastSeenAt: now,
        createdAt: now,
      },
    ],
    localOnly: true,
  }
}
