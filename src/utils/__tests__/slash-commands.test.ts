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
})
