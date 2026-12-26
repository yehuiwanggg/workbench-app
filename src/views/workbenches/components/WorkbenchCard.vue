<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppActionSheet from '@/components/AppActionSheet.vue'
import type { BoundWorkbenchRow } from '@/services/workbench-connection'

defineProps<{
  row: BoundWorkbenchRow
  label: string
  meta: string
  current: boolean
}>()

const emit = defineEmits<{
  open: []
  rename: []
  remove: []
  disconnect: []
}>()

const sheetOpen = ref(false)
const manageItems = [
  { id: 'rename', label: '修改备注' },
  { id: 'disconnect', label: '断开本台' },
  { id: 'remove', label: '删除工作台', danger: true },
]

function manage(): void {
  sheetOpen.value = true
}

function onManage(id: string): void {
  if (id === 'rename') emit('rename')
  else if (id === 'disconnect') emit('disconnect')
  else if (id === 'remove') emit('remove')
}
</script>

<template>
  <view class="wb-card" hover-class="wb-card-press" @tap="emit('open')">
    <view class="wb-icon"><AppIcon name="monitor" :size="24" tone="primary" /></view>
    <view class="wb-main">
      <view class="wb-title-row">
        <text class="wb-name">{{ label }}</text>
        <view class="pill" :class="row.online ? 'pill-green' : 'pill-grey'">
          <view class="dot" :class="row.online ? 'dot-online' : 'dot-offline'" />
          {{ row.online ? '可用' : '不可用' }}
        </view>
      </view>
      <text class="wb-meta">{{ meta }}</text>
      <text v-if="row.error" class="wb-meta is-error">{{ row.error }}</text>
      <view class="wb-foot">
        <view class="wb-manage" role="button" @tap.stop="manage">管理</view>
        <view v-if="current" class="wb-state">
          <AppIcon name="check" :size="12" tone="primary" :stroke-width="2.2" />
          <text>使用中</text>
        </view>
        <template v-else>
          <text class="wb-action-text">切换</text>
          <AppIcon name="chevron-right" :size="14" tone="faint" />
        </template>
      </view>
    </view>
  </view>
  <AppActionSheet
    :visible="sheetOpen"
    :items="manageItems"
    @select="onManage"
    @close="sheetOpen = false"
  />
</template>

<style scoped lang="scss">
.wb-card {
  padding: 24rpx 22rpx;
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
  transition: transform 160ms;
}

.wb-card-press {
  transform: scale(0.99);
}

.wb-icon {
  flex: none;
  width: 64rpx;
  height: 64rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.wb-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.wb-title-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.wb-name {
  flex: 1;
  min-width: 0;
  font-size: var(--text-base);
  font-weight: 600;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-meta {
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--muted);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.wb-meta.is-error {
  color: var(--red);
}

.wb-foot {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 6rpx;
}

.wb-manage {
  flex: none;
  min-height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 18rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.wb-action-text {
  margin-left: auto;
  font-size: var(--text-xs);
  color: var(--ink-2);
}

/* 「使用中」是状态不是动作，用轻量 badge 区分，避免被误认为可点击按钮。 */
.wb-state {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4rpx;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.4;
}
</style>
