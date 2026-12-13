import { ApiError, request } from '@/api/http'

/** 与 src/manifest.json 的 appid 保持一致；release 清单按它归档。 */
export const APP_ID = '__UNI__99DA4AF'

/** 可选的热更新资源包：版本号高于当前 APK 时下载安装，不必重新出 APK。 */
export interface AppWgtRelease {
  versionCode: number
  versionName: string | null
  fileName: string
  fileSize: number | null
  sha256: string | null
  changelog: string[]
  publishedAt: string | null
  downloadUrl: string
}

export interface AppRelease {
  appId: string
  platform: 'android' | 'ios'
  versionCode: number
  versionName: string
  minSupportedVersionCode: number | null
  fileName: string
  fileSize: number | null
  sha256: string | null
  changelog: string[]
  force: boolean
  publishedAt: string | null
  downloadUrl: string
  wgt: AppWgtRelease | null
}

/**
 * 查询最新版本。控制面没有发布记录时返回 null，客户端静默当作“已是最新”。
 * 更新检查发生在登录前后都可能，所以这里显式关闭鉴权。
 */
export async function fetchLatestRelease(platform: 'android' | 'ios' = 'android'): Promise<AppRelease | null> {
  try {
    const payload = await request<{ release: AppRelease }>({
      path: `/cp/v1/apps/${encodeURIComponent(APP_ID)}/releases/latest?platform=${platform}`,
      auth: false,
    })
    return payload.release ?? null
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) return null
    throw error
  }
}
