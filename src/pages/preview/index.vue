<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'

/**
 * 手机端预览页：只加载桌面网关签发的短时局域网预览地址。
 * 只允许 http(s)，避免被构造的 URL 拉起本地文件或其它 scheme。
 */
const url = ref('')
const title = ref('预览')
const invalid = ref(false)

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  const decoded = raw?.url ? decodeURIComponent(String(raw.url)) : ''
  const name = raw?.title ? decodeURIComponent(String(raw.title)) : '预览'
  title.value = name
  try {
    uni.setNavigationBarTitle({ title: name })
  } catch {
    // 忽略标题设置失败
  }
  if (!/^https?:\/\//i.test(decoded)) {
    invalid.value = true
    return
  }
  url.value = decoded
})

onShow(() => {
  syncAppLockState()
})

function onMessage(): void {
  // 预览页不处理业务消息；保留事件避免某些基座告警。
}
</script>

<template>
  <view class="preview-page">
    <web-view v-if="url" :src="url" @message="onMessage" />
    <view v-else-if="invalid" class="preview-empty">
      <text>预览地址无效</text>
      <text class="preview-hint">请回到工作台重新打开预览。</text>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.preview-page {
  min-height: 100vh;
  background: var(--bg);
}

.preview-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
  padding: 160rpx 48rpx;
  color: var(--ink);
  font-size: var(--text-base);
}

.preview-hint {
  color: var(--muted);
  font-size: var(--text-sm);
}
</style>
