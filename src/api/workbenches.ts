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
