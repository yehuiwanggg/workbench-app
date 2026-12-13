/**
 * 有上限的键值缓存：用来存会话里的图片 data URI。
 * 长会话/多图不能无限涨内存，超过上限按最久未使用淘汰。
 */
export interface BoundedCache<T> {
  values: Record<string, T>
  order: string[]
}

export function emptyBoundedCache<T>(): BoundedCache<T> {
  return { values: {}, order: [] }
}

/** 写入并返回新对象（Vue 通过整体替换触发更新），上层不用关心淘汰细节。 */
export function putBounded<T>(cache: BoundedCache<T>, key: string, value: T, limit: number): BoundedCache<T> {
  const max = Number.isSafeInteger(limit) && limit > 0 ? limit : 1
  const order = cache.order.filter((item) => item !== key)
  order.push(key)
  const values = { ...cache.values, [key]: value }
  while (order.length > max) {
    const evicted = order.shift()
    if (evicted !== undefined) delete values[evicted]
  }
  return { values, order }
}