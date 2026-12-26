import { describe, expect, it } from 'vitest'
import { filterWorkbenchProjects, isWorkbenchProject } from '@/utils/workbench-project'

describe('workbench-project filter', () => {
  it('只保留识别出项目类型的条目', () => {
    expect(isWorkbenchProject({ kind: 'web' })).toBe(true)
    expect(isWorkbenchProject({ kind: 'java' })).toBe(true)
    expect(isWorkbenchProject({ kind: 'other' })).toBe(false)
    expect(isWorkbenchProject({ kind: '' })).toBe(false)
    expect(isWorkbenchProject({})).toBe(false)
  })

  it('过滤掉测试夹具和未识别条目', () => {
    const projects = [
      { id: 'a', kind: 'web' },
      { id: 'b', kind: '' },
      { id: 'c', kind: 'other' },
      { id: 'd', kind: 'java' },
    ]
    expect(filterWorkbenchProjects(projects).map((item) => item.id)).toEqual(['a', 'd'])
  })
})
