import { describe, expect, it } from 'vitest'
import { emptyBoundedCache, putBounded } from '@/utils/bounded-cache'

describe('bounded-cache', () => {
  it('超过上限时淘汰最久未使用的项', () => {
    let cache = emptyBoundedCache<string>()
    cache = putBounded(cache, 'a', '1', 2)
    cache = putBounded(cache, 'b', '2', 2)
    cache = putBounded(cache, 'c', '3', 2)
    expect(cache.values).toEqual({ b: '2', c: '3' })
    expect(cache.order).toEqual(['b', 'c'])
  })

  it('重复写同一个 key 会刷新它的位置', () => {
    let cache = emptyBoundedCache<string>()
    cache = putBounded(cache, 'a', '1', 2)
    cache = putBounded(cache, 'b', '2', 2)
    cache = putBounded(cache, 'a', '1-new', 2)
    cache = putBounded(cache, 'c', '3', 2)
    expect(cache.values).toEqual({ a: '1-new', c: '3' })
  })

  it('非法上限按 1 处理，至少保留最后写入的一项', () => {
    let cache = putBounded(emptyBoundedCache<string>(), 'a', '1', 0)
    cache = putBounded(cache, 'b', '2', 0)
    expect(cache.values).toEqual({ b: '2' })
  })
})