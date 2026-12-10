/**
 * 工作台备注名。
 *
 * 工作台显示名由电脑端机器名（如 DESKTOP-8A29RCM）决定，手机上改不了服务端字段，
 * 所以备注只存在本机：同一台工作台在不同手机上可以起不同名字，也不影响电脑端。
 */
const STORAGE_KEY = 'workbench.alias.v1'
const MAX_LENGTH = 24

type AliasMap = Record<string, string>

function readAll(): AliasMap {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    return raw && typeof raw === 'object' ? (raw as AliasMap) : {}
  } catch {
    return {}
  }
}

export function getWorkbenchAlias(id: string): string {
  if (!id) return ''
  return readAll()[id] ?? ''
}

export function setWorkbenchAlias(id: string, alias: string): void {
  if (!id) return
  const map = readAll()
  const value = alias.trim().slice(0, MAX_LENGTH)
  if (value === '') {
    delete map[id]
  } else {
    map[id] = value
  }
  try {
    uni.setStorageSync(STORAGE_KEY, map)
  } catch {
    // 存储写失败时保持原样，不阻断页面交互。
  }
}

/** 有备注用备注，没有就退回机器名；两者都空时给一个可读的兜底。 */
export function workbenchLabel(id: string, fallback: string): string {
  return getWorkbenchAlias(id) || fallback || '本机工作台'
}