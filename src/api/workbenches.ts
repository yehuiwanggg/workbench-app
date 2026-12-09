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
