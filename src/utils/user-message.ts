/**
 * 用户消息在时间线里的展示。
 *
 * 应用端发消息时会在文本后面补「[文件] 名称」，桥再追加「[图片]」标记；这些行
 * 对桌面端和桥有用，但手机上附件改用缩略图和文件条展示，气泡里再铺一遍就是重复。
 * 这里只做展示裁剪，不改发给网关的原文。
 */

/** 取出消息里的文件附件名（去重、去空）。 */
export function userMessageFiles(text: string): string[] {
  const names: string[] = []
  for (const line of text.split('\n')) {
    const value = line.trim()
    if (!value.startsWith('[文件]')) continue
    const name = value.slice('[文件]'.length).trim()
    if (name !== '' && !names.includes(name)) names.push(name)
  }
  return names
}

/** 气泡正文：去掉附件标记行，只留用户自己输入的内容。 */
export function userMessageText(text: string): string {
  const kept = text.split('\n').filter((line) => {
    const value = line.trim()
    if (value === '[图片]') return false
    if (value.startsWith('[文件]')) return false
    return true
  })
  return kept.join('\n').trim()
}