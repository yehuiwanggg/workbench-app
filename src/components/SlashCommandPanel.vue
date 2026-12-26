<script setup lang="ts">
/**
 * 输入框上方的斜杠命令候选。只负责展示与点选，过滤逻辑在 utils/slash-commands。
 */
import type { GatewayCommand } from '@/api/gateway'

defineProps<{
  commands: GatewayCommand[]
  query: string
  /** 高亮项（键盘选中或列表首项）。 */
  activeIndex?: number
}>()

const emit = defineEmits<{
  pick: [command: GatewayCommand]
}>()
</script>

<template>
  <view class="cw-slash-panel" role="listbox" aria-label="可用斜杠命令">
    <view class="cw-slash-head">
      <text class="cw-slash-title">斜杠命令</text>
      <text class="cw-slash-query">{{ query === '' ? '选择一条，或继续输入' : `/${query}` }}</text>
    </view>
    <view v-if="commands.length === 0" class="cw-slash-empty">
      没有匹配的命令，可以直接输入后发送
    </view>
    <scroll-view v-else class="cw-slash-list" scroll-y :show-scrollbar="false">
      <view
        v-for="(item, index) in commands"
        :key="item.name"
        class="cw-slash-item"
        :class="{ 'is-active': index === (activeIndex ?? 0) }"
        role="option"
        :aria-label="`/${item.name} ${item.description}`"
        :aria-selected="index === (activeIndex ?? 0)"
        @tap="emit('pick', item)"
      >
        <view class="cw-slash-main">
          <text class="cw-slash-name">/{{ item.name }}</text>
          <text class="cw-slash-desc">{{ item.description || '可用命令' }}</text>
        </view>
        <text v-if="item.hint" class="cw-slash-usage">{{ item.hint }}</text>
      </view>
    </scroll-view>
  </view>
</template>

<style scoped lang="scss">
.cw-slash-panel {
  display: flex;
  flex-direction: column;
  max-height: 46vh;
  padding: 10rpx 8rpx 8rpx;
  border: 1rpx solid var(--line);
  border-radius: 20rpx;
  background: var(--surface);
  box-shadow: 0 16rpx 40rpx rgba(15, 23, 42, 0.16);
}

.cw-slash-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 4rpx 14rpx 10rpx;
}

.cw-slash-title {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--muted);
}

.cw-slash-query {
  margin-left: auto;
  max-width: 55%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-xs);
  color: var(--faint);
}

.cw-slash-empty {
  padding: 18rpx 14rpx 20rpx;
  font-size: var(--text-sm);
  color: var(--faint);
}

.cw-slash-list {
  max-height: 38vh;
}

.cw-slash-item {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 14rpx 14rpx;
  border-radius: 14rpx;
}

.cw-slash-item.is-active {
  background: var(--surface-2);
}

.cw-slash-item:active {
  background: var(--primary-soft);
}

.cw-slash-main {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
  min-width: 0;
}

.cw-slash-name {
  flex: none;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--primary);
}

.cw-slash-desc {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-sm);
  color: var(--muted);
}

.cw-slash-usage {
  padding-left: 2rpx;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-xs);
  color: var(--faint);
}
</style>
