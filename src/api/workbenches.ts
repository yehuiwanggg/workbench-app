import type { DevicePublicKey, PairingResult, WorkbenchSummary } from '@/types/control-plane'
import { request } from './http'

export async function listWorkbenches(): Promise<WorkbenchSummary[]> {
  const result = await request<{ workbenches: WorkbenchSummary[] }>({ path: '/cp/v1/workbenches' })
  return result.workbenches
}

export function confirmPairing(input: {
  workbenchId: string
  code: string
  deviceName: string
  devicePublicKey: DevicePublicKey
}): Promise<PairingResult> {
  return request<PairingResult>({
    path: '/cp/v1/pair/confirm',
    method: 'POST',
    body: input,
  })
}

/** 只凭 6 位配对码确认：由控制面在账号名下的待确认配对里匹配工作台。 */
export function confirmPairingByCode(input: {
  code: string
  deviceName: string
  devicePublicKey: DevicePublicKey
}): Promise<PairingResult> {
  return request<PairingResult>({
    path: '/cp/v1/pair/confirm-code',
    method: 'POST',
    body: input,
  })
}

/**
 * 登录后免配对码绑定自己账号下的工作台：重装 App / 换手机时恢复用。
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
