<script setup lang="ts">
/**
 * 会话底部排队区：显示还没开始执行的排队消息，支持编辑、删除、立即插队。
 * 只负责展示和收集操作，接口调用交给会话页，便于失败时页面统一提示。
 */
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { QueueRow } from '@/components/chat/queue-types'

const props = defineProps<{ items: QueueRow[]; running: boolean; busyIds: string[] }>()
const emit = defineEmits<{
  (event: 'edit', item: QueueRow, text: string): void
  (event: 'remove', item: QueueRow): void
  (event: 'steer', item: QueueRow): void
}>()

const editingId = ref('')
const draft = ref('')

/** 排队消息只展示文本部分；附件块显示为 [文件]。 */
function textOf(item: QueueRow): string {
  const parts: string[] = []
  for (const block of item.content) {
    if (!block || typeof block !== 'object') continue
    const record = block as { type?: string; text?: string; name?: string }
    if (record.type === 'text' && typeof record.text === 'string' && record.text.trim() !== '') {
      parts.push(record.text.trim())
    } else if (record.type === 'file') {
      parts.push(`[文件] ${record.name ?? ''}`.trim())
    }
  }
  return parts.join(' ') || '排队消息'
}

function busy(item: QueueRow): boolean {
  return props.busyIds.includes(item.id)
}

function openEdit(item: QueueRow): void {
  editingId.value = item.id
  draft.value = textOf(item)
}

function cancelEdit(): void {
  editingId.value = ''
  draft.value = ''
}

function saveEdit(item: QueueRow): void {
  const text = draft.value.trim()
  if (text === '') return
  editingId.value = ''
  emit('edit', item, text)
}
</script>

<template>
  <view v-if="items.length > 0" class="cw-queue-list">
    <view v-for="item in items" :key="item.id" class="cw-queue-row">
      <text class="cw-queue-text">{{ textOf(item) }}</text>
      <view class="cw-queue-actions">
        <view class="cw-queue-action" :class="{ 'is-busy': busy(item) }" role="button" aria-label="编辑" @tap="openEdit(item)">
          <AppIcon name="edit" :size="14" :stroke-width="1.8" tone="muted" />
        </view>
        <view class="cw-queue-action" :class="{ 'is-busy': busy(item) }" role="button" aria-label="删除" @tap="emit('remove', item)">
          <AppIcon name="trash" :size="14" :stroke-width="1.8" tone="muted" />
        </view>
        <view v-if="running" class="cw-queue-action" :class="{ 'is-busy': busy(item) }" role="button" aria-label="立即插队" @tap="emit('steer', item)">
          <AppIcon name="arrow-up" :size="14" :stroke-width="2" tone="primary" />
        </view>
      </view>
    </view>

    <view v-if="editingId !== ''" class="cw-queue-mask" @tap="cancelEdit">
      <view class="cw-queue-dialog" @tap.stop>
        <textarea
          v-model="draft"
          class="cw-queue-input"
          :maxlength="-1"
          auto-height
          placeholder="编辑排队消息"
        />
        <view class="cw-queue-dialog-actions">
          <view class="pw-btn is-ghost cw-queue-btn" role="button" @tap="cancelEdit">取消</view>
          <view
            class="pw-btn is-primary cw-queue-btn"
            role="button"
            @tap="saveEdit(items.find((entry) => entry.id === editingId) ?? items[0]!)"
          >保存</view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-queue-list {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin: 0 24rpx 8rpx;
}

.cw-queue-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 52rpx;
  padding: 8rpx 8rpx 8rpx 20rpx;
  border-radius: 14rpx;
  border: 1rpx solid #dde6f4;
  background: var(--surface-3);
}

.cw-queue-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
  color: #475467;
}

.cw-queue-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4rpx;
}

.cw-queue-action {
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10rpx;
}

.cw-queue-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  background: rgba(15, 23, 42, 0.42);
}

.cw-queue-dialog {
  width: 100%;
  max-width: 640rpx;
  padding: 24rpx;
  border-radius: 20rpx;
  background: var(--surface);
}

.cw-queue-input {
  width: 100%;
  min-height: 132rpx;
  max-height: 360rpx;
  padding: 16rpx;
  box-sizing: border-box;
  border-radius: 12rpx;
  border: 1rpx solid #dbe4f2;
  background: var(--surface-2);
  font-size: var(--text-base);
  color: #1f2a44;
}

.cw-queue-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 16rpx;
  margin-top: 20rpx;
}

.cw-queue-btn {
  min-width: 120rpx;
  height: 64rpx;
  font-size: var(--text-sm);
}
</style>
