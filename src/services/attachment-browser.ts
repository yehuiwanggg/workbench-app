import type { PickedAttachment } from './attachment-picker'

export function pickBrowser(images: boolean, limit: number): Promise<PickedAttachment[]> {
  return new Promise((resolve, reject) => {
    uni.chooseFile({
      count: limit,
      type: images ? 'image' : 'all',
      success(result) {
        const selected = Array.isArray(result.tempFiles) ? result.tempFiles : []
        resolve(selected.slice(0, limit).map(entry => {
          const item = entry as unknown as { file?: File; name?: string; path?: string; size?: number }
          const file = entry instanceof File ? entry : item.file
          return { name: file?.name || item.name || 'attachment', path: item.path || '',
            file, mediaType: file?.type, size: file?.size ?? item.size ?? 0 }
        }))
      },
      fail: error => reject(new Error(/cancel/i.test(error.errMsg) ? '已取消选择' : '无法选择文件')),
    })
  })
}

export async function readBrowser(item: PickedAttachment, limit: number): Promise<string> {
  let file: Blob | undefined = item.file
  if (!file && item.path.startsWith('blob:')) file = await (await fetch(item.path)).blob()
  if (!file || !file.size || file.size > limit) throw new Error('附件不可用，请重选')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('浏览器读取文件失败'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}
