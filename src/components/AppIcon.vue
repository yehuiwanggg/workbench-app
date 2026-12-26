<script setup lang="ts">
import { computed } from 'vue'
import { iconUri, type IconTone } from './icons'

/**
 * 图标渲染组件。
 *
 * 不能用内联 <svg>：uni-app App 端页面不渲染模板里的 svg（H5 正常），
 * 图标会整体消失，所以这里用 background-image + SVG data URI（说明见 icons.ts）。
 */
const props = defineProps<{
  name: string
  size?: number | string
  tone?: IconTone
  strokeWidth?: number | string
}>()

const box = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size || '24px'))

const uri = computed(() => iconUri(props.name, props.tone ?? 'ink', Number(props.strokeWidth ?? 1.8)))

const boxStyle = computed(() => ({
  width: box.value,
  height: box.value,
  backgroundImage: `url(${uri.value})`,
}))
</script>

<template>
  <view class="app-icon" :class="`tone-${tone ?? 'ink'}`" aria-hidden="true" :style="boxStyle" />
</template>

<style scoped>
.app-icon {
  display: block;
  flex: none;
  background-repeat: no-repeat;
  background-position: center;
  background-size: 100% 100%;
}
</style>
