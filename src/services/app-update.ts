import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { fetchLatestRelease, type AppRelease } from '@/api/releases'
import { getServerUrl } from '@/services/token-store'
import { hasPlusRuntime } from '@/services/platform'
import {
  beginUpdateDownload,
  finishUpdateDownload,
  markUpdateInstalling,
  markUpdatePreparing,
  normalizeDownloadPercent,
  setUpdateDownloadProgress,
} from '@/stores/update-progress'
import { shouldCheckUpdateOnForeground } from '@/utils/update'

export interface AppVersionInfo {
  versionName: string
  versionCode: number
}

const DEFAULT_VERSION_NAME = '0.1.0'
const DEFAULT_VERSION_CODE = 100
const CHECK_DELAY_MS = 1800
/** 手动检查失败后的重试延迟：给工作台重连/控制面抖动留出恢复时间。 */
const MANUAL_RETRY_DELAY_MS = 800
const APK_CACHE_KEY = 'workbench.update.apk.v1'
// 已应用的 wgt 版本：APK 版本号不变，只能靠这个标记避免重复提示同一个资源包。
const WGT_STATE_KEY = 'workbench.update.wgt.v1'
const UPDATE_CHECK_KEY = 'workbench.update.lastCheck.v1'

interface WgtState {
  versionCode: number
  appliedAt: number
}

function readWgtState(): WgtState | null {
  try {
    const value = uni.getStorageSync(WGT_STATE_KEY) as Partial<WgtState> | null | undefined
    if (!value || typeof value !== 'object') return null
    if (typeof value.versionCode !== 'number') return null
    return { versionCode: value.versionCode, appliedAt: Number(value.appliedAt) || 0 }
  } catch {
    return null
  }
}

function writeWgtState(versionCode: number): void {
  try {
    uni.setStorageSync(WGT_STATE_KEY, { versionCode, appliedAt: Date.now() })
  } catch {
    // 写不进去最多下次再提示一次，不影响本次安装。
  }
}

/**
 * 资源包版本高于当前 APK、且没应用过才提示。
 * APK 已经追上资源包版本时（升级安装后）也不再需要 wgt。
 */
export function shouldApplyWgt(release: AppRelease, current: AppVersionInfo): boolean {
  const wgt = release.wgt
  if (!wgt) return false
  if (!Number.isFinite(wgt.versionCode) || wgt.versionCode <= current.versionCode) return false
  const applied = readWgtState()
  return applied === null || wgt.versionCode > applied.versionCode
}

export interface CachedApk {
  versionCode: number
  versionName: string
  filePath: string
  fileSize: number
  /** 下载并通过校验后的 SHA-256；旧缓存没有该字段时必须重新下载。 */
  sha256?: string
  savedAt: number
}

let checking = false

/** 同步版本信息用于「我的」页展示；真正的更新判断仍以原生版本号为准。 */
export function getAppVersion(): AppVersionInfo {
  try {
    const info = uni.getAppBaseInfo()
    const versionCode = Number.parseInt(info.appVersionCode || '', 10)
    return {
      versionName: info.appVersion || DEFAULT_VERSION_NAME,
      versionCode: Number.isFinite(versionCode) && versionCode > 0 ? versionCode : DEFAULT_VERSION_CODE,
    }
  } catch {
    return { versionName: DEFAULT_VERSION_NAME, versionCode: DEFAULT_VERSION_CODE }
  }
}

export function isNativeApp(): boolean {
  try {
    return uni.getSystemInfoSync().uniPlatform === 'app'
  } catch {
    return false
  }
}

export function shouldPromptUpdate(release: AppRelease, current: AppVersionInfo): boolean {
  return release.versionCode > current.versionCode
}

export function isForceUpdate(release: AppRelease, current: AppVersionInfo): boolean {
  return release.force || (release.minSupportedVersionCode !== null && current.versionCode < release.minSupportedVersionCode)
}

/** 已保存的安装包与远端发布记录是否完全匹配。 */
export function canUseCachedApk(
  cache: CachedApk | null,
  release: AppRelease,
  actualSize?: number | null,
): boolean {
  if (!cache || !cache.filePath) return false
  if (cache.versionCode !== release.versionCode) return false
  if (cache.fileSize <= 0) return false
  if (release.fileSize !== null && cache.fileSize !== release.fileSize) return false
  if (actualSize !== undefined && actualSize !== null && actualSize !== cache.fileSize) return false
  // 清单有哈希时缓存也必须记录同一个哈希；旧缓存没有哈希，宁可重新下载。
  if (release.sha256 && cache.sha256 !== release.sha256) return false
  return true
}

/** App 已经升到缓存对应版本后，旧安装包不再需要保留。 */
export function shouldCleanCachedApk(cache: CachedApk | null, current: AppVersionInfo): boolean {
  return cache !== null && cache.versionCode <= current.versionCode
}

function readCachedApk(): CachedApk | null {
  try {
    const value = uni.getStorageSync(APK_CACHE_KEY) as Partial<CachedApk> | null | undefined
    if (!value || typeof value !== 'object') return null
    if (typeof value.versionCode !== 'number' || typeof value.filePath !== 'string') return null
    if (typeof value.fileSize !== 'number') return null
    return {
      versionCode: value.versionCode,
      versionName: typeof value.versionName === 'string' ? value.versionName : '',
      filePath: value.filePath,
      fileSize: value.fileSize,
      sha256: typeof value.sha256 === 'string' ? value.sha256 : undefined,
      savedAt: typeof value.savedAt === 'number' ? value.savedAt : 0,
    }
  } catch {
    return null
  }
}

function writeCachedApk(cache: CachedApk): void {
  try {
    uni.setStorageSync(APK_CACHE_KEY, cache)
  } catch {
    // 缓存不可用时只影响下次是否重新下载，不影响本次安装。
  }
}

function clearCachedApk(): void {
  const cache = readCachedApk()
  if (cache?.filePath) {
    uni.removeSavedFile({ filePath: cache.filePath, complete: () => undefined })
  }
  try {
    uni.removeStorageSync(APK_CACHE_KEY)
  } catch {
    // 忽略本地存储清理失败。
  }
}

/** 启动检查更新前调用：安装成功后的首次启动会清掉上一版安装包。 */
export function cleanupUpdateCache(current: AppVersionInfo = getAppVersion()): void {
  const cache = readCachedApk()
  if (shouldCleanCachedApk(cache, current)) clearCachedApk()
}

function resolveCachedApk(release: AppRelease): Promise<string | null> {
  return new Promise((resolve) => {
    const cache = readCachedApk()
    if (!cache || cache.versionCode !== release.versionCode) {
      resolve(null)
      return
    }
    uni.getSavedFileInfo({
      filePath: cache.filePath,
      success: async (info) => {
        if (canUseCachedApk(cache, release, info.size)) {
          try {
            // 缓存文件也可能被替换；命中缓存同样要校验哈希，不能只信存储里的元数据。
            await verifyDownloadedFile(cache.filePath, release.sha256, '安装包')
            resolve(cache.filePath)
            return
          } catch {
            clearCachedApk()
            resolve(null)
            return
          }
        }
        clearCachedApk()
        resolve(null)
      },
      fail: () => {
        clearCachedApk()
        resolve(null)
      },
    })
  })
}

function saveDownloadedApk(tempFilePath: string, release: AppRelease): Promise<string> {
  return new Promise((resolve) => {
    uni.saveFile({
      tempFilePath,
      success: (result) => {
        const write = (fileSize: number): void => {
          writeCachedApk({
            versionCode: release.versionCode,
            versionName: release.versionName,
            filePath: result.savedFilePath,
            fileSize,
            sha256: release.sha256 ?? undefined,
            savedAt: Date.now(),
          })
        }
        // 清单的 fileSize 可能为空；缓存实际大小要取保存后的文件信息，
        // 否则下一次缓存命中会因 fileSize=0 被误判为不可用。
        uni.getSavedFileInfo({
          filePath: result.savedFilePath,
          success: (info) => write(info.size),
          fail: () => write(release.fileSize ?? 0),
        })
        resolve(result.savedFilePath)
      },
      fail: () => resolve(tempFilePath),
    })
  })
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

function formatSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return ''
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function normalizeDownloadUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  return `${getServerUrl().replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`
}

/** 读取 App 下载目录里的文件为字节；仅 APP-PLUS 路径调用。 */
function readFileBytes(path: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const plusApi = (globalThis as { plus?: any }).plus
    if (!plusApi?.io) {
      reject(new Error('当前环境不支持校验安装包'))
      return
    }
    plusApi.io.resolveLocalFileSystemURL(
      path,
      (entry: any) => {
        entry.file(
          (file: any) => {
            const reader = new plusApi.io.FileReader()
            reader.onloadend = (event: { target?: { result?: unknown } }) => {
              const result = event.target?.result
              if (typeof result !== 'string') {
                reject(new Error('读取安装包失败'))
                return
              }
              const comma = result.indexOf(',')
              if (comma < 0) {
                reject(new Error('读取安装包失败'))
                return
              }
              const binary = atob(result.slice(comma + 1))
              const bytes = new Uint8Array(binary.length)
              for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
              resolve(bytes)
            }
            reader.onerror = () => reject(new Error('读取安装包失败'))
            // plus.io.FileReader 只提供 readAsDataURL/readAsText，没有
            // readAsArrayBuffer；大包下会有一次 base64 峰值，但这是平台限制。
            reader.readAsDataURL(file)
          },
          () => reject(new Error('读取安装包失败')),
        )
      },
      () => reject(new Error('无法访问安装包')),
    )
  })
}

function expectedSha256(value: string | null | undefined): string {
  const digest = (value ?? '').trim().toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error('发布清单缺少有效的 SHA-256，已拒绝安装')
  }
  return digest
}

async function verifyDownloadedFile(
  path: string,
  sha256Value: string | null | undefined,
  label: string,
): Promise<void> {
  const expected = expectedSha256(sha256Value)
  const bytes = await readFileBytes(path)
  const actual = bytesToHex(sha256(bytes))
  if (actual !== expected) throw new Error(`${label}完整性校验失败，请重新下载`)
}

function showInstallError(message: string, retry?: () => void): void {
  uni.showModal({
    title: '更新失败',
    content: message,
    showCancel: Boolean(retry),
    confirmText: retry ? '重试' : '知道了',
    cancelText: '稍后',
    success: (result) => {
      if (result.confirm && retry) retry()
    },
  })
}

function installApk(filePath: string): void {
  // 鸿蒙没有 plus 运行时，走不了 APK 安装；这里兜底避免直接崩在 plus.runtime。
  if (!hasPlusRuntime()) {
    showInstallError('当前系统请通过华为应用市场更新。')
    return
  }
  // 这里同样不用 uni.showLoading：它在 App 端是原生等待框，和下载覆盖层叠加会闪两次。
  markUpdateInstalling()
  plus.runtime.install(
    filePath,
    { force: false },
    () => {
      finishUpdateDownload()
      plus.runtime.restart()
    },
    (error) => {
      finishUpdateDownload()
      showInstallError(
        error.message || '无法启动安装程序，请允许本应用安装未知来源应用后重试。',
        () => installApk(filePath),
      )
    },
  )
}

async function downloadAndInstall(release: AppRelease): Promise<void> {
  // #ifdef APP-PLUS
  const cachedPath = await resolveCachedApk(release)
  if (cachedPath) {
    installApk(cachedPath)
    return
  }
  clearCachedApk()
  // 进度改用页面内覆盖层：uni.showLoading 每调一次都会先 close 再重建原生等待框，
  // 按百分比反复调用就是等待框持续销毁重建，下载时看起来一直在闪。
  beginUpdateDownload(release.versionName)
  let lastPercent = -1
  const task = uni.downloadFile({
    url: normalizeDownloadUrl(release.downloadUrl),
    success: async (result) => {
      if (result.statusCode !== 200) {
        finishUpdateDownload()
        showInstallError('安装包下载失败，请稍后重试。', () => void downloadAndInstall(release))
        return
      }
      markUpdatePreparing()
      try {
        await verifyDownloadedFile(result.tempFilePath, release.sha256, '安装包')
      } catch (error) {
        finishUpdateDownload()
        showInstallError(error instanceof Error ? error.message : '安装包校验失败', () => void downloadAndInstall(release))
        return
      }
      const filePath = await saveDownloadedApk(result.tempFilePath, release)
      finishUpdateDownload()
      installApk(filePath)
    },
    fail: () => {
      finishUpdateDownload()
      showInstallError('无法连接更新服务器，请检查手机网络后重试。', () => void downloadAndInstall(release))
    },
  })
  task.onProgressUpdate((progress) => {
    // 只在显示的百分比真正变化时写状态，避免每字节回调都触发一次渲染。
    const percent = normalizeDownloadPercent(progress.progress)
    if (percent === lastPercent) return
    lastPercent = percent
    setUpdateDownloadProgress(percent, progress.totalBytesWritten, progress.totalBytesExpectedToWrite)
  })
  // #endif
}

function saveWgtFile(tempFilePath: string): Promise<string> {
  return new Promise((resolve) => {
    uni.saveFile({
      tempFilePath,
      success: (result) => resolve(result.savedFilePath),
      fail: () => resolve(tempFilePath),
    })
  })
}

function installWgt(filePath: string, versionCode: number): void {
  if (!hasPlusRuntime()) {
    showInstallError('当前系统不支持资源包热更新，请通过应用市场更新。')
    return
  }
  markUpdateInstalling()
  plus.runtime.install(
    filePath,
    // 资源包的 versionCode 高于 APK，必须允许强制安装，否则会被版本号校验挡下。
    { force: true },
    () => {
      // 先记标记再重启：新包启动时不会再提示同一个资源包。
      writeWgtState(versionCode)
      finishUpdateDownload()
      plus.runtime.restart()
    },
    (error) => {
      finishUpdateDownload()
      showInstallError(error.message || '资源包安装失败，请稍后重试。', () => installWgt(filePath, versionCode))
    },
  )
}

async function downloadAndApplyWgt(release: AppRelease): Promise<void> {
  // #ifdef APP-PLUS
  const wgt = release.wgt
  if (!wgt) return
  beginUpdateDownload(wgt.versionName ?? release.versionName)
  let lastPercent = -1
  const task = uni.downloadFile({
    url: normalizeDownloadUrl(wgt.downloadUrl),
    success: async (result) => {
      if (result.statusCode !== 200) {
        finishUpdateDownload()
        showInstallError('资源包下载失败，请稍后重试。', () => void downloadAndApplyWgt(release))
        return
      }
      markUpdatePreparing()
      try {
        await verifyDownloadedFile(result.tempFilePath, wgt.sha256, '资源包')
      } catch (error) {
        finishUpdateDownload()
        showInstallError(error instanceof Error ? error.message : '资源包校验失败', () => void downloadAndApplyWgt(release))
        return
      }
      const filePath = await saveWgtFile(result.tempFilePath)
      finishUpdateDownload()
      installWgt(filePath, wgt.versionCode)
    },
    fail: () => {
      finishUpdateDownload()
      showInstallError('无法连接更新服务器，请检查手机网络后重试。', () => void downloadAndApplyWgt(release))
    },
  })
  task.onProgressUpdate((progress) => {
    const percent = normalizeDownloadPercent(progress.progress)
    if (percent === lastPercent) return
    lastPercent = percent
    setUpdateDownloadProgress(percent, progress.totalBytesWritten, progress.totalBytesExpectedToWrite)
  })
  // #endif
}

/** 只改 JS/CSS 的资源包：不改版本号，装完自动重启。 */
function promptWgtUpdate(release: AppRelease): void {
  const wgt = release.wgt
  if (!wgt) return
  const size = formatSize(wgt.fileSize)
  uni.showModal({
    title: '有新内容可更新',
    content: [
      `资源包：${wgt.versionName ?? wgt.versionCode}`,
      size ? `大小：${size}` : '',
      ...(wgt.changelog ?? []).slice(0, 4),
      '更新后应用会自动重启。',
    ].filter(Boolean).join('\n'),
    confirmText: '立即更新',
    cancelText: '稍后',
    success: (result) => {
      if (result.confirm) void downloadAndApplyWgt(release)
    },
  })
}

function promptUpdate(release: AppRelease, current: AppVersionInfo): void {
  const force = isForceUpdate(release, current)
  const lines = [
    `新版本：${release.versionName}（${release.versionCode}）`,
    `大小：${formatSize(release.fileSize) || '未知'}`,
    ...release.changelog.slice(0, 6),
  ]
  if (force) lines.push('', '此版本为必要更新，完成后才能继续使用。')
  uni.showModal({
    title: '发现新版本',
    content: lines.filter(Boolean).join('\n'),
    showCancel: !force,
    confirmText: '立即更新',
    cancelText: '稍后',
    success: (result) => {
      if (result.confirm) void downloadAndInstall(release)
    },
  })
}

function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * 手动检查失败后再试一次：控制面限流或工作台重连期间，首个请求很容易失败。
 * 自动检查保持单次静默，避免启动阶段产生无谓的重试流量。
 */
async function fetchLatestReleaseForCheck(manual: boolean): Promise<AppRelease | null> {
  try {
    return await fetchLatestRelease('android')
  } catch (error) {
    if (!manual) throw error
    await delay(MANUAL_RETRY_DELAY_MS)
    return fetchLatestRelease('android')
  }
}

/**
 * 检查更新。manual=false 时用于启动后的静默检查，网络失败不打扰用户。
 * 手动检查期间 checking 一直为 true，重试也不会放开并发入口。
 */
export async function checkForUpdate(options: { silent?: boolean; manual?: boolean } = {}): Promise<void> {
  const manual = options.manual === true
  if (!isNativeApp()) {
    if (manual) toast('请在手机 App 内检查更新')
    return
  }
  // 鸿蒙原生包没有 plus.runtime，APK/wgt 两条安装路径都不可用。
  if (!hasPlusRuntime()) {
    if (manual) toast('鸿蒙版本请通过华为应用市场更新')
    return
  }
  if (checking) return
  checking = true
  try {
    const current = getAppVersion()
    cleanupUpdateCache(current)
    const release = await fetchLatestReleaseForCheck(manual)
    try {
      uni.setStorageSync(UPDATE_CHECK_KEY, Date.now())
    } catch {
      // 记录检查时间失败只会让前台检查更频繁，不影响更新流程。
    }
    if (!release) {
      if (manual) toast('已是最新版本')
      return
    }
    if (shouldPromptUpdate(release, current)) {
      promptUpdate(release, current)
      return
    }
    if (shouldApplyWgt(release, current)) {
      promptWgtUpdate(release)
      return
    }
    if (manual) toast('已是最新版本')
  } catch {
    if (manual) toast('检查更新失败，请稍后重试')
  } finally {
    checking = false
  }
}

/** 启动后延迟检查，避免和首屏登录、会话加载抢焦点。 */
export function scheduleUpdateCheck(): void {
  // #ifdef APP-PLUS
  setTimeout(() => {
    void checkForUpdate({ silent: true })
  }, CHECK_DELAY_MS)
  // #endif
}

/** 从后台回到前台时的静默检查：6 小时内不重复自动检查。 */
export function checkForUpdateOnForeground(): void {
  // #ifdef APP-PLUS
  let last = 0
  try {
    const raw = uni.getStorageSync(UPDATE_CHECK_KEY)
    last = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
  } catch {
    last = 0
  }
  if (!shouldCheckUpdateOnForeground(last)) return
  void checkForUpdate({ silent: true })
  // #endif
}

/** 「关于」里展示版本与更新说明：读取最新发布记录，不触发下载。 */
export async function loadReleaseNotes(): Promise<{
  versionName: string
  versionCode: number
  changelog: string[]
  publishedAt: string | null
} | null> {
  const release = await fetchLatestRelease('android')
  if (!release) return null
  return {
    versionName: release.versionName,
    versionCode: release.versionCode,
    changelog: Array.isArray(release.changelog) ? release.changelog : [],
    publishedAt: release.publishedAt,
  }
}
