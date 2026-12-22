import type { GatewayCommand } from '@/api/gateway'

/**
 * 斜杠命令补全的纯逻辑：判断输入是否处于「选命令」阶段、过滤候选、生成填入文本。
 * 命令本身仍由 DSH 解析，这里只做提示，不另外维护一套命令语义。
 */

/** 只有整段输入是「前导斜杠 + 命令名」时才补全；一旦出现空格就进入参数阶段，面板收起。 */
export function slashQuery(text: string): string | null {
  const match = /^\/([a-zA-Z0-9_-]*)$/.exec(text)
  return match ? match[1].toLowerCase() : null
}

/** 老版本桥没有 /commands 路由时，至少让最常用的几条命令可见。 */
export const FALLBACK_SLASH_COMMANDS: GatewayCommand[] = [
  {
    name: 'plan',
    description: '进入计划模式，先给方案再动手',
    hint: '/plan [需求]；/plan off 退出',
  },
  {
    name: 'goal',
    description: '设定长期目标，完成后自动续行',
    hint: '/goal <目标>；pause / resume / clear',
  },
  {
    name: 'compact',
    description: '压缩当前会话上下文，释放窗口',
    hint: '/compact',
  },
]

const MAX_SLASH_ITEMS = 8

/** 按命令名前缀过滤；没有命中时保留空列表，让面板提示可继续直接发送。 */
export function filterSlashCommands(
  commands: readonly GatewayCommand[],
  query: string,
  limit = MAX_SLASH_ITEMS,
): GatewayCommand[] {
  const needle = query.trim().toLowerCase()
  const seen = new Set<string>()
  const result: GatewayCommand[] = []
  for (const command of commands) {
    const name = String(command?.name ?? '').trim()
    if (name === '' || seen.has(name)) continue
    if (needle !== '' && !name.toLowerCase().startsWith(needle)) continue
    seen.add(name)
    result.push({ ...command, name })
    if (result.length >= limit) break
  }
  return result
}

/** 选中命令后填入输入框：带一个空格，方便继续写目标或参数。 */
export function commandDraft(name: string): string {
  return `/${String(name).trim()} `
}
