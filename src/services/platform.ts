/**
 * 运行平台判定：安卓/iOS 的 plus 运行时与鸿蒙（无 plus）分开处理。
 * 鸿蒙包用 uni 标准 API，不能调用 plus.*，否则会直接报错。
 */
export function hasPlusRuntime(): boolean {
  return typeof (globalThis as { plus?: unknown }).plus !== 'undefined'
}

export function isHarmonyRuntime(): boolean {
  if (hasPlusRuntime()) return false
  try {
    return uni.getSystemInfoSync().uniPlatform === 'app'
  } catch {
    return false
  }
}