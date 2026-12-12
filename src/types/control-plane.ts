export interface Account {
  id: string
  username: string
  displayName: string
  instanceRole: string
  personalOrgId: string | null
}

export interface SessionPayload {
  user: Account
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export interface WorkbenchSummary {
  id: string
  name: string
  version: string | null
  /** 桌面端心跳上报的网关地址；控制面已改为优先给隧道直连地址。 */
  gatewayUrl?: string | null
  online: boolean
  lastSeenAt: string | null
  createdAt: string
}

export interface DevicePublicKey {
  kty: 'EC'
  crv: 'P-256'
  x: string
  y: string
}

export interface PairingResult {
  pairingGrant: string
  grantExpiresIn: number
  /** gatewayUrl 是优先下发的隧道地址；relayGatewayUrl 是控制面中继，隧道不通时回退。 */
  workbench: { id: string; name: string; gatewayUrl: string | null; relayGatewayUrl?: string | null }
  device: { id: string; name: string }
  scopes: string[]
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    retryable: boolean
    requestId: string
    details?: unknown
  }
}
