/** 工作台状态里的项目：只有识别出具体项目类型的条目才展示，未识别/other 不算项目。 */
export function isWorkbenchProject(project: { kind?: string }): boolean {
  const kind = (project.kind ?? '').trim()
  return kind !== '' && kind !== 'other'
}

export function filterWorkbenchProjects<T extends { kind?: string }>(projects: T[]): T[] {
  return projects.filter(isWorkbenchProject)
}
