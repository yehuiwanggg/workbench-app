import { describe, expect, it } from 'vitest'
import { groupSessionsByProject, projectName } from '@/services/session-projects'
import type { GatewaySession } from '@/api/gateway'

function session(id: string, cwd: string): GatewaySession {
  return {
    id,
    title: id,
    cwd,
    running: false,
    blank: false,
    updatedAt: 0,
    model: null,
  }
}

describe('groupSessionsByProject', () => {
  it('同一目录合并成一个项目，并统计会话数', () => {
    const projects = groupSessionsByProject([
      session('a', 'D:\\project\\person-workbench'),
      session('b', 'D:\\project\\person-workbench'),
    ])
    expect(projects).toHaveLength(1)
    expect(projects[0].name).toBe('person-workbench')
    expect(projects[0].count).toBe(2)
  })

  it('同名但路径不同的目录分开计算', () => {
    const projects = groupSessionsByProject([
      session('a', 'D:\\work\\app'),
      session('b', 'E:\\other\\app'),
    ])
    expect(projects.map((item) => item.path)).toEqual(['D:\\work\\app', 'E:\\other\\app'])
  })

  it('没有工作目录的会话不算项目', () => {
    expect(groupSessionsByProject([session('a', ''), session('b', '   ')])).toEqual([])
  })

  it('会话多的项目排前面，数量相同按名字排', () => {
    const projects = groupSessionsByProject([
      session('a', 'D:\\project\\b'),
      session('b', 'D:\\project\\a'),
      session('c', 'D:\\project\\a'),
    ])
    expect(projects.map((item) => item.name)).toEqual(['a', 'b'])
  })
})

describe('projectName', () => {
  it('取路径最后一段，Windows 和 POSIX 分隔符都认', () => {
    expect(projectName('D:\\project\\person-workbench')).toBe('person-workbench')
    expect(projectName('/home/me/app/')).toBe('app')
  })

  it('没有目录时归到本机', () => {
    expect(projectName('')).toBe('本机')
  })
})