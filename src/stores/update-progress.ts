import { reactive } from 'vue'

/** 更新流程的三个阶段：下载安装包 → 落到本地缓存 → 拉起系统安装器。 */
export type UpdateProgressPhase = 'downloading' | 'preparing' | 'installing'

interface UpdateProgressState {
  visible: boolean
  phase: UpdateProgressPhase
  versionName: string
  percent: number
  receivedBytes: number
  totalBytes: number
}

const state = reactive<UpdateProgressState>({
  visible: false,
  phase: 'downloading',
  versionName: '',
  percent: 0,
  receivedBytes: 0,
  totalBytes: 0,
})

export function useUpdateProgress(): UpdateProgressState {
  return state
}

/**
 * 百分比收敛成 0–100 的整数。
 * 下载回调给的值可能带小数或异常值，直接当进度条宽度会出现 NaN 或越界。
 */
export function normalizeDownloadPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function beginUpdateDownload(versionName: string): void {
  state.visible = true
  state.phase = 'downloading'
  state.versionName = versionName
  state.percent = 0
  state.receivedBytes = 0
  state.totalBytes = 0
}

/**
 * 只接受前进的进度：慢网络下下载回调会重复、偶尔乱序触发，
 * 允许倒退会让进度条来回跳，看起来还是在闪。
 */
export function setUpdateDownloadProgress(
  percent: number,
  receivedBytes: number,
  totalBytes: number,
): void {
  if (!state.visible) return
  const next = normalizeDownloadPercent(percent)
  if (next < state.percent) return
  state.percent = next
  if (Number.isFinite(receivedBytes)) state.receivedBytes = Math.max(0, receivedBytes)
  if (Number.isFinite(totalBytes) && totalBytes > 0) state.totalBytes = totalBytes
}

/** 下载完成，正在把安装包保存到缓存：进度保持 100%，不让百分比跳回去。 */
export function markUpdatePreparing(): void {
  if (!state.visible) return
  state.phase = 'preparing'
  state.percent = 100
}

/** 拉起系统安装器：不再显示百分比，避免和安装界面自己的进度条抢视线。 */
export function markUpdateInstalling(): void {
  state.visible = true
  state.phase = 'installing'
  state.percent = 100
}

export function finishUpdateDownload(): void {
  state.visible = false
  state.phase = 'downloading'
  state.versionName = ''
  state.percent = 0
  state.receivedBytes = 0
  state.totalBytes = 0
}