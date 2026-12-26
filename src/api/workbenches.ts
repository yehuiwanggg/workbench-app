import type { DevicePublicKey, PairingResult, WorkbenchSummary } from '@/types/control-plane'
import { request } from './http'

export async function listWorkbenches(): Promise<WorkbenchSummary[]> {
  const result = await request<{ workbenches: WorkbenchSummary[] }>({ path: '/cp/v1/workbenches' })
  return result.workbenches
}

/**
 * 登录后绑定自己账号下的工作台：重装 App / 换手机时恢复用。
 * 服务端校验工作台归属后直接签发 pairingGrant，手机再拿它去网关换设备令牌。
 */
export function bindWorkbench(input: {
  workbenchId: string
  deviceName: string
  devicePublicKey: DevicePublicKey
}): Promise<PairingResult> {
  return request<PairingResult>({
    path: `/cp/v1/workbenches/${encodeURIComponent(input.workbenchId)}/bind`,
    method: 'POST',
    body: { deviceName: input.deviceName, devicePublicKey: input.devicePublicKey },
  })
}

/** 删除账号下的一台工作台（同时会让已配对设备失去访问授权）。 */
export function deleteWorkbench(workbenchId: string): Promise<null> {
  return request<null>({
    path: `/cp/v1/workbenches/${encodeURIComponent(workbenchId)}`,
    method: 'DELETE',
  })
}

/** 仅撤销本机对某台工作台的授权，不删除工作台本身（其他手机/工作台授权不受影响）。 */
export function revokeWorkbenchGrant(workbenchId: string, deviceId: string): Promise<null> {
  return request<null>({
    path: `/cp/v1/workbenches/${encodeURIComponent(workbenchId)}/devices/${encodeURIComponent(deviceId)}`,
    method: 'DELETE',
  })
}
