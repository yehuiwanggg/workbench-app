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

/**
 * 内置命令的中文说明。命令名与参数语法保持英文，方便直接输入和跨端一致；
 * 说明与用法统一用中文，避免把 DSH 的英文描述直接展示在手机面板上。
 */
const COMMAND_ZH: Record<string, { description: string; hint?: string }> = {
  plan: {
    description: '进入或退出计划模式，先规划再执行',
    hint: '用法：/plan [需求]，/plan off 退出',
  },
  goal: {
    description: '设定或查看长期任务目标，完成后自动续行',
    hint: '用法：/goal <目标>，或 pause / resume / edit / clear',
  },
  compact: {
    description: '压缩较早的会话历史，释放上下文空间',
  },
  permission: {
    description: '切换权限预设（沙箱模式与审批策略）',
    hint: '用法：/permission <预设>',
  },
  export: {
    description: '将会话日志导出为 ZIP 压缩包',
  },
  feedback: {
    description: '记录关于本次会话的反馈',
    hint: '用法：/feedback <内容>',
  },
}

/** 为已知命令补充中文说明；未登记的新命令保留 DSH 返回的原文。 */
export function localizeSlashCommand(command: GatewayCommand): GatewayCommand {
  const zh = COMMAND_ZH[String(command?.name ?? '').trim().toLowerCase()]
  if (!zh) return command
  return {
    ...command,
    description: zh.description,
    ...(zh.hint ? { hint: zh.hint } : {}),
  }
}

/** 老版本桥没有 /commands 路由时，至少让最常用的几条命令可见。 */
export const FALLBACK_SLASH_COMMANDS: GatewayCommand[] = ['plan', 'goal', 'compact'].map((name) =>
  localizeSlashCommand({ name, description: '' }),
)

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
    result.push(localizeSlashCommand({ ...command, name }))
    if (result.length >= limit) break
  }
  return result
}

/** 选中命令后填入输入框：带一个空格，方便继续写目标或参数。 */
export function commandDraft(name: string): string {
  return `/${String(name).trim()} `
}
