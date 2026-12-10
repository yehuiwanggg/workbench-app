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
  /** gatewayUrl 由桌面端心跳上报；没上报过时为空，配对后无法直接连网关。 */
  workbench: { id: string; name: string; gatewayUrl: string | null }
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
