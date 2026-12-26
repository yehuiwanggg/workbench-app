<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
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
      <text v-if="row.error" class="wb-meta">{{ row.error }}</text>
      <view class="wb-meta-row">
        <view class="wb-tools">
          <view class="wb-edit" role="button" aria-label="修改备注" @tap.stop="emit('rename')">
            <AppIcon name="edit" :size="15" tone="muted" />
          </view>
          <view class="wb-edit" role="button" aria-label="断开本台" @tap.stop="emit('disconnect')">
            <AppIcon name="logout" :size="15" tone="muted" />
          </view>
          <view class="wb-edit" role="button" aria-label="删除工作台" @tap.stop="emit('remove')">
            <AppIcon name="trash" :size="15" tone="muted" />
          </view>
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
  </view>
</template>

<style scoped lang="scss">
.wb-card {
  padding: 30rpx 26rpx;
  display: flex;
  align-items: flex-start;
  gap: 20rpx;
  border: 1rpx solid var(--line);
  border-radius: 34rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
  transition: transform 160ms;
}

.wb-card-press {
  transform: scale(0.99);
}

.wb-icon {
  flex: none;
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.wb-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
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

.wb-meta-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12rpx;
  min-width: 0;
}

.wb-meta {

  min-width: 0;
  font-size: var(--text-xs);
  color: var(--muted);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.wb-tools {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10rpx;
}

/* 备注按钮只改名字，不触发整行进入会话，所以模板里必须 @tap.stop。 */
.wb-edit {
  flex: none;
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: var(--surface-2);
}

.wb-action-text {
  font-size: var(--text-xs);
  color: var(--ink-2);
}

/* 「使用中」是状态不是动作，用轻量 badge 区分，避免被误认为可点击按钮。 */
.wb-state {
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
