import type { GatewaySession } from '@/api/gateway'

export interface SessionProject {
  /** 项目身份就是工作目录，同名不同目录不会被合并。 */
  id: string
  name: string
  path: string
  count: number
}

/**
 * 会话页和项目页必须用同一份聚合，否则同一个工作台会在两处显示不同的项目数。
 * 项目以工作目录为身份：目录同名但路径不同的两个项目分开算，没有目录的会话不算项目。
 */
export function groupSessionsByProject(sessions: GatewaySession[]): SessionProject[] {
  const grouped = new Map<string, SessionProject>()
  for (const item of sessions) {
    const path = (item.cwd || '').trim()
    if (path === '') continue
    const existing = grouped.get(path)
    if (existing) {
      existing.count += 1
      continue
    }
    grouped.set(path, { id: path, name: pathName(path), path, count: 1 })
  }
  // 会话最多的项目排前面，避免最常用的项目被挤到横向滚动的最右侧。
  return Array.from(grouped.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  )
}

/** 会话列表里的项目名：没有绑定目录的会话归到「本机」，不参与项目统计。 */
export function projectName(cwd: string): string {
  const path = (cwd || '').trim()
  return path === '' ? '本机' : pathName(path)
}

function pathName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || path
}