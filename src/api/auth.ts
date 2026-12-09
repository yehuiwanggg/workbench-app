import type { SessionPayload } from '@/types/control-plane'
import { request } from './http'

export function login(username: string, password: string, deviceLabel: string): Promise<SessionPayload> {
  return request<SessionPayload>({
    path: '/cp/v1/auth/login',
    method: 'POST',
    body: { username, password, deviceLabel },
    auth: false,
  })
}

export function register(
  username: string,
  password: string,
  displayName: string,
  deviceLabel: string,
): Promise<SessionPayload> {
  return request<SessionPayload>({
    path: '/cp/v1/auth/register',
    method: 'POST',
    body: { username, password, displayName, deviceLabel },
    auth: false,
  })
}

export function logout(refreshToken: string): Promise<null> {
  return request<null>({
    path: '/cp/v1/auth/logout',
    method: 'POST',
    body: { refreshToken },
    auth: false,
  })
}
