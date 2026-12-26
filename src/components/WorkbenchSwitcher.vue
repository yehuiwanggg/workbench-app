<script setup lang="ts">
/**
 * 会话/项目页顶部的工作台卡片：点开列出所有已配对工作台，选中即切换。
 * 气泡位置按卡片实际位置量，宽度跟卡片对齐。
 */
import { getCurrentInstance, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { WorkbenchBinding } from '@/services/bindings'
import { workbenchLabel } from '@/services/workbench-alias'

const props = defineProps<{
  items: WorkbenchBinding[]
  currentId: string
  name: string
  meta: string
  connected: boolean
}>()

const emit = defineEmits<{
  (event: 'change', id: string): void
  (event: 'manage'): void
}>()

const instance = getCurrentInstance()
const open = ref(false)
const top = ref(0)
const right = ref(0)
const width = ref(0)
const maxHeight = ref(0)

function openMenu(): void {
  try {
    // 页面里同时挂着会话/项目两个视图，各自都有一个 .wb-switch；
    // 必须限定在本组件内查询，否则会量到另一个隐藏视图的位置，弹层跑偏。
    const query = instance?.proxy ? uni.createSelectorQuery().in(instance.proxy) : uni.createSelectorQuery()
    query
      .select('.wb-switch')
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
        const screenWidth = Number(info.windowWidth) || 375
        const screenHeight = Number(info.windowHeight) || 600
        const below = rect && typeof rect.bottom === 'number' && rect.bottom > 0 ? rect.bottom + 8 : 60
        top.value = below
        if (rect && typeof rect.right === 'number' && rect.right > 0) {
          right.value = Math.max(8, screenWidth - rect.right)
          width.value = Math.max(240, Math.min(rect.width ?? 240, screenWidth - right.value - 8))
        } else {
          right.value = 12
          width.value = 0
        }
        maxHeight.value = Math.max(200, screenHeight - below - 24)
      })
      .exec()
  } catch {
    top.value = 60
    right.value = 12
    width.value = 0
    maxHeight.value = 0
  }
  open.value = true
}

function pick(id: string): void {
  open.value = false
  if (id !== props.currentId) emit('change', id)
}

function manage(): void {
  open.value = false
  emit('manage')
}
</script>

<template>
  <view class="pw-device-line wb-switch" role="button" @tap="openMenu">
    <view class="pw-online-dot" :class="{ 'is-offline': !connected }" />
    <AppIcon name="monitor" :size="18" :tone="connected ? 'primary' : 'faint'" />
    <text>{{ name }}</text>
    <text class="pw-device-meta">{{ meta }}</text>
    <AppIcon name="chevron-down" :size="16" tone="faint" />
  </view>

  <view v-if="open" class="wb-mask" @tap="open = false">
    <view
      class="wb-menu"
      :style="{
        top: `${top}px`,
        right: `${right}px`,
        maxHeight: `${maxHeight}px`,
        ...(width > 0 ? { width: `${width}px` } : {}),
      }"
      @tap.stop
    >
      <scroll-view scroll-y class="wb-list">
        <view
          v-for="item in items"
          :key="item.id"
          class="wb-item"
          role="button"
          @tap="pick(item.id)"
        >
          <text class="wb-item-name">{{ workbenchLabel(item.id, item.name) || item.id }}</text>
          <AppIcon v-if="item.id === currentId" name="check" :size="16" tone="primary" />
        </view>
      </scroll-view>
      <view class="wb-manage" role="button" @tap="manage">
        <text>管理工作台</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.wb-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 60;
}

.wb-menu {
  position: absolute;
  min-width: 280rpx;
  display: flex;
  flex-direction: column;
  border-radius: 20rpx;
  border: 1rpx solid var(--line-strong);
  background: var(--surface);
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.18);
  overflow: hidden;
}

.wb-list {
  max-height: 52vh;
}

.wb-item {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 24rpx 28rpx;
}

.wb-item + .wb-item {
  border-top: 1rpx solid var(--line);
}

.wb-item:active {
  background: var(--surface-2);
}

.wb-item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-base);
  color: #1f2a44;
}

.wb-manage {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22rpx;
  border-top: 1rpx solid var(--line-strong);
}

.wb-manage text {
  font-size: var(--text-base);
  color: #0b63f0;
}
</style>
