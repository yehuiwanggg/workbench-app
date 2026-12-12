<script setup lang="ts">
// 工作台选择已并入常驻 Shell 的「工作台」Tab；旧入口统一重定向，避免维护两份列表 UI。
import { onLoad } from '@dcloudio/uni-app'

onLoad(() => {
  uni.reLaunch({ url: '/pages/shell/index?tab=workbenches' })
})
</script>

<template>
  <view class="pw-screen" />
</template>
