<script setup lang="ts">
/**
 * 会话底部的“任务”卡片：读取 DSH 的 todo 投影，按 已完成 / 进行中 / 待处理 展示。
 * 只读状态，不做勾选和删除；列表为空时整张卡片不渲染。
 */
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { GatewayTodo } from '@/api/gateway'

const props = defineProps<{ todos: GatewayTodo[] }>()

const expanded = ref(true)

const counts = computed(() => ({
  completed: props.todos.filter((todo) => todo.status === 'completed').length,
  inProgress: props.todos.filter((todo) => todo.status === 'in_progress').length,
  pending: props.todos.filter((todo) => todo.status === 'pending').length,
}))

const summary = computed(() =>
  [
    counts.value.completed > 0 ? `${counts.value.completed} 已完成` : '',
    counts.value.inProgress > 0 ? `${counts.value.inProgress} 进行中` : '',
    counts.value.pending > 0 ? `${counts.value.pending} 待处理` : '',
  ]
    .filter((part) => part !== '')
    .join(' · '),
)

function toggle(): void {
  expanded.value = !expanded.value
}
</script>

<template>
  <view v-if="todos.length > 0" class="cw-todo-card">
    <view class="cw-todo-head" role="button" @tap="toggle">
      <AppIcon name="checklist" :size="15" :stroke-width="1.9" tone="muted" />
      <text class="cw-todo-title">任务</text>
      <text class="cw-todo-summary">{{ summary }}</text>
      <AppIcon
        class="cw-todo-chevron"
        :name="expanded ? 'chevron-up' : 'chevron-down'"
        :size="12"
        :stroke-width="2"
        tone="faint"
      />
    </view>

    <view v-if="expanded" class="cw-todo-rows">
      <view v-for="(todo, index) in todos" :key="`${index}-${todo.content}`" class="cw-todo-row">
        <AppIcon
          v-if="todo.status === 'completed'"
          class="cw-todo-state"
          name="check"
          :size="12"
          :stroke-width="2.4"
          tone="success"
        />
        <view
          v-else
          class="cw-todo-dot"
          :class="todo.status === 'in_progress' ? 'is-active' : 'is-pending'"
          aria-hidden="true"
        />
        <text class="cw-todo-text" :class="`is-${todo.status}`">{{ todo.content }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-todo-card {
  flex: none;
  margin: 0 24rpx 8rpx;
  padding: 12rpx 20rpx;
  border-radius: 18rpx;
  border: 1rpx solid rgba(11, 99, 240, 0.12);
  background: var(--surface);
}

.cw-todo-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-height: 36rpx;
}

.cw-todo-title {
  font-size: var(--text-sm);
  color: #1f2a44;
  font-weight: 600;
}

.cw-todo-summary {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
  color: #6b7a99;
}

.cw-todo-chevron {
  flex: none;
}

.cw-todo-rows {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 10rpx 0 4rpx 26rpx;
}

.cw-todo-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-height: 28rpx;
}

.cw-todo-state {
  flex: none;
}

.cw-todo-dot {
  flex: none;
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  box-sizing: border-box;
}

.cw-todo-dot.is-active {
  border: 3rpx solid #0b63f0;
  background: transparent;
}

.cw-todo-dot.is-pending {
  background: #c4cbd8;
}

.cw-todo-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
}

.cw-todo-text.is-completed {
  color: #12b76a;
}

.cw-todo-text.is-in_progress {
  color: #1f2a44;
}

.cw-todo-text.is-pending {
  color: #94a3b8;
}
</style>
