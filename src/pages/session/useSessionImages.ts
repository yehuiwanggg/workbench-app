import { computed, ref, type Ref } from 'vue'
import { getGatewayImage, type GatewayImageRef, type GatewayTimelineItem } from '@/api/gateway'
import { emptyBoundedCache, putBounded, type BoundedCache } from '@/utils/bounded-cache'
import type { PickedAttachment } from '@/services/attachment-picker'

const IMAGE_CACHE_LIMIT = 60

/**
 * 会话图片缓存与查看：按 attachmentId 缓存 data URL，限制条数并按最久未使用淘汰；
 * 预览优先走系统看图器（支持缩放/保存），不可用时退回页内大图。
 */
export function useSessionImages(sessionId: Ref<string>) {
  const imageCache = ref<BoundedCache<string>>(emptyBoundedCache())
  const imageData = computed(() => imageCache.value.values)
  const imageLoading = new Set<string>()
  const previewSrc = ref('')

  async function hydrateImages(items: GatewayTimelineItem[]): Promise<void> {
    const refs = items.flatMap((item) => item.imageRefs ?? [])
    for (const ref of refs) {
      const id = ref.attachmentId
      if (imageData.value[id] || imageLoading.has(id)) continue
      imageLoading.add(id)
      try {
        const result = await getGatewayImage(sessionId.value, id)
        if (result.data) {
          imageCache.value = putBounded(
            imageCache.value,
            id,
            `data:${result.mediaType || ref.mediaType};base64,${result.data}`,
            IMAGE_CACHE_LIMIT,
          )
        }
      } catch {
        // 单张图片失败不影响消息正文。
      } finally {
        imageLoading.delete(id)
      }
    }
  }

  function previewImage(ref: GatewayImageRef): void {
    const src = imageData.value[ref.attachmentId]
    if (!src) return
    if (typeof uni.previewImage === 'function') {
      uni.previewImage({ urls: [src], current: src, indicator: 'none' })
      return
    }
    previewSrc.value = src
  }

  /** 把本地选中的图片登记成可渲染的缩略图：App 用本地文件路径，H5 用 object URL。 */
  function registerLocalImages(files: PickedAttachment[]): GatewayImageRef[] {
    const refs: GatewayImageRef[] = []
    files.forEach((file, index) => {
      const key = `local-img-${Date.now()}-${index}`
      let src = ''
      try {
        src =
          file.file && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file.file)
            : file.path
      } catch {
        src = file.path
      }
      if (src === '') return
      imageCache.value = putBounded(imageCache.value, key, src, IMAGE_CACHE_LIMIT)
      refs.push({ attachmentId: key, mediaType: file.mediaType ?? 'image/jpeg', name: file.name })
    })
    return refs
  }

  function resetImages(): void {
    imageCache.value = emptyBoundedCache()
  }

  return { imageData, previewSrc, hydrateImages, previewImage, registerLocalImages, resetImages }
}
