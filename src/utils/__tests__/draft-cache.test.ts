import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearDraft,
  DRAFT_TTL_MS,
  MAX_DRAFT_ATTACHMENTS,
  MAX_DRAFT_TEXT,
  readDraft,
  saveDraft,
  type ComposerDraft,
} from '@/utils/draft-cache'

/** 用内存 Map 模拟 uni 的同步存储；value 为 '' 表示没存过，和真机行为一致。 */
const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => {
      storage.set(key, value)
    },
    removeStorageSync: (key: string) => {
      storage.delete(key)
    },
  })
})

function storageKey(sessionId: string): string {
  return `workbench.composer.draft.v1::signed-out:${sessionId}`
}

function freshDraft(overrides: Partial<ComposerDraft> = {}): ComposerDraft {
  return { text: '', attachments: [], savedAt: Date.now() - 1000, ...overrides }
}

describe('会话草稿缓存', () => {
  it('存进去的文字和附件能原样读回来', () => {
    const savedAt = Date.now() - 60_000
    saveDraft('s-1', {
      text: '把首页的间距调大一点',
      attachments: [
        { name: 'a.png', size: 1024, path: '/tmp/a.png' },
        { name: 'b.pdf', size: 2048, path: '/tmp/b.pdf', uri: 'content://x/b.pdf' },
      ],
      savedAt,
    })

    const draft = readDraft('s-1')
    expect(draft).not.toBeNull()
    expect(draft?.text).toBe('把首页的间距调大一点')
    expect(draft?.attachments).toEqual([
      { name: 'a.png', size: 1024, path: '/tmp/a.png' },
      { name: 'b.pdf', size: 2048, path: '/tmp/b.pdf', uri: 'content://x/b.pdf' },
    ])
    expect(draft?.savedAt).toBe(savedAt)
  })

  it('不同会话的草稿互不串，清一个不影响另一个', () => {
    saveDraft('s-a', freshDraft({ text: 'A 的草稿' }))
    saveDraft('s-b', freshDraft({ text: 'B 的草稿' }))

    expect(readDraft('s-a')?.text).toBe('A 的草稿')
    expect(readDraft('s-b')?.text).toBe('B 的草稿')
    expect(readDraft('s-c')).toBeNull()

    clearDraft('s-a')
    expect(readDraft('s-a')).toBeNull()
    expect(readDraft('s-b')?.text).toBe('B 的草稿')
  })

  it('超过 7 天的草稿读出来是空，并顺手删掉', () => {
    saveDraft('s-old', freshDraft({ text: '半句话', savedAt: Date.now() - DRAFT_TTL_MS - 1000 }))
    expect(storage.has(storageKey('s-old'))).toBe(true)

    expect(readDraft('s-old')).toBeNull()
    expect(storage.has(storageKey('s-old'))).toBe(false)
  })

  it('超长文本只保留前 8000 字', () => {
    saveDraft('s-long', freshDraft({ text: '字'.repeat(MAX_DRAFT_TEXT + 500) }))

    const draft = readDraft('s-long')
    expect(draft?.text).toHaveLength(MAX_DRAFT_TEXT)
  })

  it('存储里是损坏 JSON 或结构不对时返回空并清理', () => {
    storage.set(storageKey('s-broken'), '{"text":"没收尾')
    expect(readDraft('s-broken')).toBeNull()
    expect(storage.has(storageKey('s-broken'))).toBe(false)

    // 结构对不上（缺 savedAt）也按坏数据清掉。
    storage.set(storageKey('s-shape'), { text: 'hi', attachments: [] })
    expect(readDraft('s-shape')).toBeNull()
    expect(storage.has(storageKey('s-shape'))).toBe(false)
  })

  it('存储给的是 JSON 字符串时也能读', () => {
    storage.set(
      storageKey('s-json'),
      JSON.stringify({ text: '字符串形态', attachments: [], savedAt: Date.now() }),
    )

    expect(readDraft('s-json')?.text).toBe('字符串形态')
  })

  it('附件最多留 9 个', () => {
    const attachments = Array.from({ length: 12 }, (_item, index) => ({
      name: `f${index}.txt`,
      size: index,
      path: `/tmp/f${index}.txt`,
    }))
    saveDraft('s-files', freshDraft({ text: '带一堆文件', attachments }))

    expect(readDraft('s-files')?.attachments).toHaveLength(MAX_DRAFT_ATTACHMENTS)
  })

  it('没字也没附件、或者会话 id 为空时不留下草稿', () => {
    saveDraft('s-empty', freshDraft())
    expect(storage.has(storageKey('s-empty'))).toBe(true)
    expect(readDraft('s-empty')).toBeNull()
    expect(storage.has(storageKey('s-empty'))).toBe(false)

    saveDraft('  ', freshDraft({ text: '没有会话 id' }))
    expect(storage.size).toBe(0)
    expect(readDraft('')).toBeNull()
  })

  it('存储抛错时安静降级，不影响发送', () => {
    vi.stubGlobal('uni', {
      getStorageSync: () => {
        throw new Error('storage unavailable')
      },
      setStorageSync: () => {
        throw new Error('storage unavailable')
      },
      removeStorageSync: () => {
        throw new Error('storage unavailable')
      },
    })

    expect(readDraft('s-x')).toBeNull()
    expect(() => saveDraft('s-x', freshDraft({ text: '写不进去' }))).not.toThrow()
    expect(() => clearDraft('s-x')).not.toThrow()
  })
})