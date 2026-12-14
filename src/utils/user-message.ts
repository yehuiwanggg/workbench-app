/**
 * 用户消息在时间线里的展示文本。
 *
 * 应用端发消息时会在文本后面补「[文件] 名称」，桥再追加「[图片]」标记；这些行
 * 对桌面端和桥有用，但手机上附件已经用图片网格/文件名列表展示过，再铺一遍就是重复。
 * 这里只做展示裁剪，不改发给网关的原文。
 */
export function userMessageText(text: string, hasImages: boolean): string {
  const kept = text.split('\n').filter((line) => {
    const value = line.trim()
    if (value === '[图片]') return false
    if (!hasImages || !value.startsWith('[文件]')) return true
    // 图片附件的文件名和网格重复；文档附件没有网格，保留文件名。
    return !/\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(value.slice('[文件]'.length).trim())
  })
  return kept.join('\n').trim()
}