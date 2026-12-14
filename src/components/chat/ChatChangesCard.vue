<script setup lang="ts">
/**
 * 一轮回复的文件改动清单。
 *
 * 之前挂在轮次开头的执行面板里（回复顶部），现在放到回复末尾、时间戳上面：
 * 先读回答，再看这轮改了哪些文件。
 */
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { GatewayChangesSummary } from '@/api/gateway'

const props = defineProps<{
  /** 这一轮的文件改动；没有改动或还没拉到时为 null。 */
  changes: GatewayChangesSummary | null
}>()

const open = ref(false)
</script>

<template>
  <view v-if="changes && changes.total > 0" class="cw-changes">
    <view class="cw-changes-head" role="button" @tap="open = !open">
      <AppIcon name="git" :size="13" :stroke-width="1.9" tone="muted" />
      <text class="cw-changes-title">改动 {{ changes.total }} 个文件</text>
      <text class="cw-changes-stat">+{{ changes.added }} −{{ changes.deleted }}</text>
      <AppIcon
        class="cw-changes-chevron"
        :name="open ? 'chevron-up' : 'chevron-down'"
        :size="11"
        :stroke-width="2"
        tone="faint"
      />
    </view>
    <scroll-view v-if="open" scroll-y class="cw-changes-list">
      <view v-for="file in changes.files" :key="file.path" class="cw-changes-row">
        <text class="cw-changes-path">{{ file.display }}</text>
        <text v-if="file.binary" class="cw-changes-counts">二进制</text>
        <text v-else-if="file.oversized" class="cw-changes-counts">过大</text>
        <text v-else class="cw-changes-counts">+{{ file.added }} −{{ file.deleted }}</text>
      </view>
    </scroll-view>
  </view>
</template>

<style scoped lang="scss">
.cw-changes {
  margin: 8rpx 0 6rpx;
  padding: 8rpx 14rpx;
  border-radius: 14rpx;
  background: rgba(15, 23, 42, 0.03);
}

.cw-changes-head {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-height: 44rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-changes-title {
  flex: none;
  color: var(--ink-2);
  font-weight: 600;
}

.cw-changes-stat {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-changes-chevron {
  flex: none;
}

.cw-changes-list {
  max-height: 360rpx;
  margin-top: 4rpx;
}

.cw-changes-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 6rpx 0;
  font-size: 20rpx;
}

.cw-changes-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-changes-counts {
  flex: none;
  color: var(--faint);
  font-variant-numeric: tabular-nums;
}
</style>