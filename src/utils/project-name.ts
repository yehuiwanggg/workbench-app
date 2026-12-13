/** 从桌面端 cwd 里取项目名，只用于手机上的标题/副标题。 */
export function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || '本机'
}