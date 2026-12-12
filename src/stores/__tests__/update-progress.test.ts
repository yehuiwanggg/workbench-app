import { beforeEach, describe, expect, it } from 'vitest'
import {
  beginUpdateDownload,
  finishUpdateDownload,
  markUpdateInstalling,
  markUpdatePreparing,
  normalizeDownloadPercent,
  setUpdateDownloadProgress,
  useUpdateProgress,
} from '@/stores/update-progress'

describe('下载进度覆盖层', () => {
  beforeEach(() => {
    finishUpdateDownload()
  })

  it('百分比收敛成 0–100 的整数', () => {
    expect(normalizeDownloadPercent(42.4)).toBe(42)
    expect(normalizeDownloadPercent(-5)).toBe(0)
    expect(normalizeDownloadPercent(140)).toBe(100)
    expect(normalizeDownloadPercent(Number.NaN)).toBe(0)
  })

  it('开始下载会重置进度并显示覆盖层', () => {
    const state = useUpdateProgress()
    beginUpdateDownload('0.1.1')
    expect(state.visible).toBe(true)
    expect(state.phase).toBe('downloading')
    expect(state.versionName).toBe('0.1.1')
    expect(state.percent).toBe(0)
    expect(state.receivedBytes).toBe(0)
  })

  it('进度只前进，重复或乱序回调不会让进度条倒退', () => {
    const state = useUpdateProgress()
    beginUpdateDownload('0.1.1')
    setUpdateDownloadProgress(30, 3_000_000, 10_000_000)
    setUpdateDownloadProgress(12, 1_200_000, 10_000_000)
    expect(state.percent).toBe(30)
    expect(state.receivedBytes).toBe(3_000_000)
    expect(state.totalBytes).toBe(10_000_000)
  })

  it('未知总大小不会把字节数写成 NaN 或负数', () => {
    const state = useUpdateProgress()
    beginUpdateDownload('0.1.1')
    setUpdateDownloadProgress(10, Number.NaN, -1)
    expect(state.percent).toBe(10)
    expect(state.receivedBytes).toBe(0)
    expect(state.totalBytes).toBe(0)
  })

  it('下载完成后进度停在 100%，准备安装时不再显示百分比', () => {
    const state = useUpdateProgress()
    beginUpdateDownload('0.1.1')
    setUpdateDownloadProgress(64, 6_400_000, 10_000_000)
    markUpdatePreparing()
    expect(state.phase).toBe('preparing')
    expect(state.percent).toBe(100)
    markUpdateInstalling()
    expect(state.phase).toBe('installing')
    expect(state.visible).toBe(true)
  })

  it('结束下载会隐藏覆盖层并清空状态', () => {
    const state = useUpdateProgress()
    beginUpdateDownload('0.1.1')
    setUpdateDownloadProgress(80, 8_000_000, 10_000_000)
    finishUpdateDownload()
    expect(state.visible).toBe(false)
    expect(state.percent).toBe(0)
    expect(state.versionName).toBe('')
  })
})