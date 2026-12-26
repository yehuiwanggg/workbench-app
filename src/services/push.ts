import { request } from '@/api/http'
import { useSession } from '@/stores/session'
import { hasNativePushModule, parsePushPayload } from '@/utils/push'

const CLIENT_KEY = 'workbench.push.client.v1'
let registering = false

interface PushApi {
  getPushClientId?: (options: { success?: (res: { cid?: string }) => void; fail?: () => void }) => void
  onPushMessage?: (callback: (res: { type?: string; data?: unknown }) => void) => void
  getSystemInfoSync?: () => { platform?: string }
}

function pushApi(): PushApi {
  return uni as unknown as PushApi
}

export function pushSupported(): boolean {
  try {
    return hasNativePushModule()
      && typeof uni !== 'undefined'
      && typeof pushApi().getPushClientId === 'function'
  } catch {
    return false
  }
}

/**
 * 把 UniPush 客户端标识登记到控制面，供服务端在任务进入待处理/完成/失败时发系统推送。
 * 打包时未启用 UniPush 或未登录时静默跳过，不影响其他功能。
 */
export async function registerPushDevice(): Promise<boolean> {
  if (registering || !useSession().signedIn) return false
  if (!pushSupported()) return false
  const api = pushApi()
  if (typeof api.getPushClientId !== 'function') return false
  registering = true
  try {
    const clientId = await new Promise<string>((resolve) => {
      try {
        api.getPushClientId!({
          success: (res) => resolve(String(res?.cid ?? '')),
          fail: () => resolve(''),
        })
      } catch {
        resolve('')
      }
    })
    if (clientId === '') return false
    let platform: 'android' | 'ios' = 'android'
    try {
      platform = api.getSystemInfoSync?.().platform === 'ios' ? 'ios' : 'android'
    } catch {
      platform = 'android'
    }
    await request({
      path: '/cp/v1/push/devices',
      method: 'POST',
      body: { clientId, platform },
    })
    try {
      uni.setStorageSync(CLIENT_KEY, clientId)
    } catch {
      // 忽略本地记录失败
    }
    return true
  } catch {
    // 控制面未升级/网络失败时忽略，下次进入应用再试。
    return false
  } finally {
    registering = false
  }
}

/** 监听系统推送点击：只处理 click，payload 解析失败直接忽略。 */
export function listenPushClicks(handler: (payload: Record<string, unknown>) => void): void {
  if (!pushSupported()) return
  const api = pushApi()
  if (typeof api.onPushMessage !== 'function') return
  try {
    api.onPushMessage((res) => {
      if (res?.type !== 'click') return
      const payload = parsePushPayload(res.data)
      if (payload !== null) handler(payload)
    })
  } catch {
    // 没有推送运行时忽略
  }
}

/** 退出登录前注销本机推送标识，避免旧账号的任务通知继续发到这台设备。 */
export async function unregisterPushDevice(): Promise<void> {
  let clientId = ''
  try {
    const raw = uni.getStorageSync(CLIENT_KEY)
    clientId = typeof raw === 'string' ? raw : ''
  } catch {
    clientId = ''
  }
  if (clientId === '') return
  try {
    await request({
      path: `/cp/v1/push/devices/${encodeURIComponent(clientId)}`,
      method: 'DELETE',
    })
  } catch {
    // 控制面不可达时至少清掉本地记录，下次登录会重新登记。
  }
  try {
    uni.removeStorageSync(CLIENT_KEY)
  } catch {
    // 忽略
  }
}
