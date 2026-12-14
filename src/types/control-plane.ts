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
  relayOnline?: boolean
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
  /** 兼容旧版字段，手机按当前服务器和工作台 ID 生成中继地址。 */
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
