<script setup lang="ts">
/**
 * 会话页「…」气泡菜单：贴着三个点下方弹出，点外部关闭。
 * 位置由会话页量好传进来（top/right 单位 px），这里只负责渲染。
 */
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

export interface MoreMenuItem {
  key: string
  label: string
}

const props = defineProps<{
  items: MoreMenuItem[]
  /** 当前项 key：列表用来给选中行打勾（项目切换）。 */
  activeKey?: string
  top?: number
  right?: number
  maxHeight?: number
}>()

const emit = defineEmits<{
  (event: 'select', key: string): void
  (event: 'close'): void
}>()

const menuStyle = computed(() => ({
  top: props.top && props.top > 0 ? `${props.top}px` : '96rpx',
  right: props.right && props.right > 0 ? `${props.right}px` : '20rpx',
  ...(props.maxHeight && props.maxHeight > 0 ? { maxHeight: `${props.maxHeight}px` } : {}),
}))
</script>

<template>
  <view class="cw-more-mask" @tap="emit('close')">
    <view class="cw-more-menu" :style="menuStyle" @tap.stop>
      <view
        v-for="item in items"
        :key="item.key"
        class="cw-more-item"
        role="button"
        @tap="emit('select', item.key)"
      >
        <text>{{ item.label }}</text>
        <AppIcon v-if="activeKey !== undefined && item.key === activeKey" name="check" :size="15" tone="primary" />
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-more-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 60;
}

.cw-more-menu {
  position: absolute;
  min-width: 280rpx;
  padding: 8rpx 0;
  border-radius: 20rpx;
  border: 1rpx solid #e3e9f4;
  background: #ffffff;
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.18);
  overflow: hidden;
}

.cw-more-item {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22rpx 32rpx;
}

.cw-more-item + .cw-more-item {
  border-top: 1rpx solid #eef2f9;
}

.cw-more-item:active {
  background: #f5f8ff;
}

.cw-more-item text {
  font-size: 28rpx;
  color: #1f2a44;
  white-space: nowrap;
}
</style>