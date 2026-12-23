import { describe, expect, it } from 'vitest'
import {
  commandDraft,
  FALLBACK_SLASH_COMMANDS,
  filterSlashCommands,
  slashQuery,
} from '../slash-commands'

describe('斜杠命令补全', () => {
  it('只有前导斜杠且没有空格时进入选命令阶段', () => {
    expect(slashQuery('/')).toBe('')
    expect(slashQuery('/go')).toBe('go')
    expect(slashQuery('/GOAL')).toBe('goal')
    expect(slashQuery('/goal 完成改造')).toBeNull()
    expect(slashQuery('  /goal')).toBeNull()
    expect(slashQuery('计划 /plan')).toBeNull()
    expect(slashQuery('')).toBeNull()
  })

  it('按前缀过滤并按名称去重', () => {
    const commands = [
      { name: 'goal', description: '目标' },
      { name: 'plan', description: '计划' },
      { name: 'goal', description: '重复' },
      { name: 'compact', description: '压缩' },
    ]
    expect(filterSlashCommands(commands, 'g').map((item) => item.name)).toEqual(['goal'])
    expect(filterSlashCommands(commands, '').map((item) => item.name)).toEqual(['goal', 'plan', 'compact'])
    expect(filterSlashCommands(commands, 'zzz')).toEqual([])
  })

  it('限制候选数量，保留顺序', () => {
    const commands = Array.from({ length: 20 }, (_, index) => ({ name: `cmd${index}`, description: '' }))
    expect(filterSlashCommands(commands, '').length).toBe(8)
    expect(filterSlashCommands(commands, '', 3).map((item) => item.name)).toEqual(['cmd0', 'cmd1', 'cmd2'])
  })

  it('内置兜底命令覆盖 plan、goal 和 compact', () => {
    expect(FALLBACK_SLASH_COMMANDS.map((item) => item.name)).toEqual(['plan', 'goal', 'compact'])
    expect(filterSlashCommands(FALLBACK_SLASH_COMMANDS, 'p').map((item) => item.name)).toEqual(['plan'])
  })

  it('选中命令后留一个空格继续写参数', () => {
    expect(commandDraft('goal')).toBe('/goal ')
    expect(commandDraft(' plan ')).toBe('/plan ')
  })

  it('内置命令保留英文名，说明和用法换成中文', () => {
    const commands = [
      { name: 'plan', description: 'Enter or leave plan mode', hint: '[off|message]' },
      { name: 'goal', description: 'Set or view the goal for a long-running task', hint: '[<objective>]' },
      { name: 'compact', description: 'Compact older conversation history' },
    ]
    const result = filterSlashCommands(commands, '')
    expect(result.map((item) => item.name)).toEqual(['plan', 'goal', 'compact'])
    expect(result[0]).toMatchObject({
      name: 'plan',
      description: '进入或退出计划模式，先规划再执行',
      hint: '用法：/plan [需求]，/plan off 退出',
    })
    expect(result[1]?.description).toContain('长期任务目标')
    expect(result[1]?.hint).toContain('pause / resume')
    expect(result[2]?.description).toContain('压缩较早的会话历史')
  })

  it('未登记的命令保留原始描述，不强行改写', () => {
    const custom = { name: 'custom', description: 'Custom command', hint: '<value>' }
    const result = filterSlashCommands([custom], 'cus')
    expect(result[0]).toEqual(custom)
  })
})
