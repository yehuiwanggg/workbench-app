import { accountStorageKey } from '@/services/token-store'
/**
 * 工作台备注名。
 *
 * 工作台显示名由电脑端机器名（如 DESKTOP-EXAMPLE）决定，手机上改不了服务端字段，
 * 所以备注只存在本机：同一台工作台在不同手机上可以起不同名字，也不影响电脑端。
 *
 * 同一台机器有两套标识：工作台接口给的是服务端 id，网关 `/health` 给的是主机名（id 和 name
 * 都是主机名）。备注必须同时挂在这两个键上，否则在「工作台」页改的备注不会出现在会话/项目页。
 */
const STORAGE_KEY = 'workbench.alias.v1'
const MAX_LENGTH = 24

type AliasMap = Record<string, string>

function readAll(): AliasMap {
  try {
    const raw = uni.getStorageSync(accountStorageKey(STORAGE_KEY))
    return raw && typeof raw === 'object' ? (raw as AliasMap) : {}
  } catch {
    return {}
  }
}

function normalizeKeys(keys: string[]): string[] {
  return [...new Set(keys.map((key) => key.trim()).filter(Boolean))]
}

export function getWorkbenchAlias(keys: string[]): string {
  const map = readAll()
  for (const key of normalizeKeys(keys)) {
    const value = map[key]
    if (value) return value
  }
  return ''
}

/**
 * 写入或清除备注：传空字符串表示清除。
 *
 * 写入时把同一份备注写到所有键上（服务端 id + 主机名），清空时一并删掉，
 * 这样不管页面手里只有哪一个标识，都能读到同一条备注。
 */
export function setWorkbenchAlias(keys: string[], alias: string): void {
  const targetKeys = normalizeKeys(keys)
  if (!targetKeys.length) return
  const map = readAll()
  const value = alias.trim().slice(0, MAX_LENGTH)
  for (const key of targetKeys) {
    if (value === '') {
      delete map[key]
    } else {
      map[key] = value
    }
  }
  try {
    uni.setStorageSync(accountStorageKey(STORAGE_KEY), map)
  } catch {
    // 存储写失败时保持原样，不阻断页面交互。
  }
}

/**
 * 有备注用备注，没有就退回机器名；两者都空时给一个可读的兜底。
 *
 * `pairedId` 是配对记录里的服务端工作台 id：会话/项目页从网关只拿到主机名，
 * 但只要这台机器是当前配对的那台，就能用配对 id 找回在工作台页设置的备注。
 */
export function workbenchLabel(id: string, machineName: string, pairedId = ''): string {
  return getWorkbenchAlias([id, machineName, pairedId]) || machineName || '本机工作台'
}