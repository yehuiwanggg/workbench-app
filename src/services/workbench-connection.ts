import { getGatewayHealth } from '@/api/gateway'
import { loadPairing } from '@/services/device-identity'
import { workbenchLabel } from '@/services/workbench-alias'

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