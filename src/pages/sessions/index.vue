<script setup lang="ts">
// 旧的四 Tab 路由已并入常驻 Shell；保留薄重定向，避免外部旧链接或历史栈落进空页。
import { onLoad } from '@dcloudio/uni-app'

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  const project = raw?.project ? `&project=${encodeURIComponent(raw.project)}` : ''
  uni.reLaunch({ url: `/pages/shell/index?tab=sessions${project}` })
})
</script>

<template>
  <view class="pw-screen" />
</template>
