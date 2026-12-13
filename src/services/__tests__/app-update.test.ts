import { describe, expect, it } from 'vitest'
import type { AppRelease } from '@/api/releases'
import {
  canUseCachedApk,
  shouldCleanCachedApk,
  isForceUpdate,
  shouldPromptUpdate,
  shouldApplyWgt,
  type CachedApk,
} from '@/services/app-update'

const release: AppRelease = {
  appId: '__UNI__99DA4AF',
  platform: 'android',
  versionCode: 101,
  versionName: '0.1.1',
  minSupportedVersionCode: 100,
  fileName: '__UNI__99DA4AF__20261213000000.apk',
  fileSize: 15_000_000,
  sha256: null,
  changelog: [],
  force: false,
  publishedAt: null,
  downloadUrl: 'http://127.0.0.1:8790/cp/v1/apps/__UNI__99DA4AF/releases/android/app.apk',
  wgt: null,
}

describe('App 更新判断', () => {
  it('wgt 只在高版本且未应用过时提示', () => {
    const wgtRelease = {
      ...release,
      versionCode: 101,
      wgt: {
        versionCode: 102,
        versionName: '0.1.2',
        fileName: 'app.wgt',
        fileSize: 1024,
        sha256: null,
        changelog: [],
        publishedAt: null,
        downloadUrl: 'http://127.0.0.1:8790/app.wgt',
      },
    }
    expect(shouldApplyWgt(wgtRelease, { versionName: '0.1.1', versionCode: 101 })).toBe(true)
    // APK 已经追上资源包版本时不再需要 wgt
    expect(shouldApplyWgt(wgtRelease, { versionName: '0.1.2', versionCode: 102 })).toBe(false)
    expect(shouldApplyWgt({ ...release, wgt: null }, { versionName: '0.1.1', versionCode: 101 })).toBe(false)
  })

  it('只有远端 versionCode 更高才提示更新', () => {
    expect(shouldPromptUpdate(release, { versionName: '0.1.0', versionCode: 100 })).toBe(true)
    expect(shouldPromptUpdate(release, { versionName: '0.1.1', versionCode: 101 })).toBe(false)
    expect(shouldPromptUpdate(release, { versionName: '0.2.0', versionCode: 200 })).toBe(false)
  })

  it('force 或低于最低支持版本时强制更新', () => {
    expect(isForceUpdate(release, { versionName: '0.1.0', versionCode: 100 })).toBe(false)
    expect(isForceUpdate(release, { versionName: '0.0.9', versionCode: 99 })).toBe(true)
    expect(
      isForceUpdate(
        { ...release, force: true, minSupportedVersionCode: null },
        { versionName: '0.1.0', versionCode: 100 },
      ),
    ).toBe(true)
  })
})

const cached: CachedApk = {
  versionCode: 101,
  versionName: '0.1.1',
  filePath: '_doc/uniapp_save/__UNI__99DA4AF__20261213000000.apk',
  fileSize: 15_000_000,
  savedAt: 1_800_000_000_000,
}

describe('更新安装包缓存', () => {
  it('版本和文件大小都匹配时才复用缓存', () => {
    expect(canUseCachedApk(cached, release)).toBe(true)
    expect(canUseCachedApk(cached, release, 15_000_000)).toBe(true)
    expect(canUseCachedApk(cached, release, 14_000_000)).toBe(false)
    expect(canUseCachedApk({ ...cached, versionCode: 100 }, release)).toBe(false)
    expect(canUseCachedApk({ ...cached, fileSize: 0 }, release)).toBe(false)
  })

  it('安装到缓存版本后清理旧安装包', () => {
    expect(shouldCleanCachedApk(cached, { versionName: '0.1.1', versionCode: 101 })).toBe(true)
    expect(shouldCleanCachedApk(cached, { versionName: '0.2.0', versionCode: 102 })).toBe(true)
    expect(shouldCleanCachedApk(cached, { versionName: '0.1.0', versionCode: 100 })).toBe(false)
    expect(shouldCleanCachedApk(null, { versionName: '0.1.0', versionCode: 100 })).toBe(false)
  })
})
