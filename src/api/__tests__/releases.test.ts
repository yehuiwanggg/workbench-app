import { beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedRequest {
  url: string
  header: Record<string, string>
  success: (response: { statusCode: number; data: unknown }) => void
}

let calls: CapturedRequest[] = []
let statusCode = 200
let body: unknown = { release: null }

beforeEach(() => {
  calls = []
  statusCode = 200
  body = { release: null }
  vi.resetModules()
  vi.stubGlobal('uni', {
    getStorageSync: () => '',
    setStorageSync: () => undefined,
    removeStorageSync: () => undefined,
    request: (options: CapturedRequest) => {
      calls.push(options)
      options.success({ statusCode, data: body })
    },
  })
})

describe('版本发布接口', () => {
  it('按 appId 查询最新版本且不带登录 token', async () => {
    body = {
      release: {
        appId: '__UNI__99DA4AF',
        platform: 'android',
        versionCode: 101,
        versionName: '0.1.1',
        minSupportedVersionCode: 100,
        fileName: 'app.apk',
        fileSize: 1,
        sha256: null,
        changelog: [],
        force: false,
        publishedAt: null,
        downloadUrl: 'http://127.0.0.1:8790/app.apk',
      },
    }
    const { fetchLatestRelease } = await import('../releases')
    const release = await fetchLatestRelease('android')
    expect(calls[0]?.url).toMatch(
      /^https?:\/\/.+\/cp\/v1\/apps\/__UNI__99DA4AF\/releases\/latest\?platform=android$/,
    )
    expect(calls[0]?.header.authorization).toBeUndefined()
    expect(release?.versionCode).toBe(101)
  })

  it('没有发布记录时返回 null', async () => {
    statusCode = 404
    body = {
      error: {
        code: 'not_found',
        message: '暂无可用版本',
        retryable: false,
        requestId: 'req_1',
      },
    }
    const { fetchLatestRelease } = await import('../releases')
    await expect(fetchLatestRelease()).resolves.toBeNull()
  })
})
