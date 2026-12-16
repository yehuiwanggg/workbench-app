<script setup lang="ts">
/**
 * 会话底部的「进行中的目标」卡片：只读展示 DSH goal 投影。
 * 目标由 /goal 命令写入，手机端不另造一套写协议，避免两边状态打架。
 */
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { GatewayGoal } from '@/api/gateway'

const props = defineProps<{ goal: GatewayGoal }>()

const phaseLabel = computed(() => {
  switch (props.goal.phase) {
    case 'active':
      return '进行中'
    case 'paused':
      return '已暂停'
    case 'blocked':
      return '受阻'
    case 'complete':
      return '已完成'
    default:
      return ''
  }
})

const iconName = computed(() => {
  if (props.goal.phase === 'blocked') return 'alert'
  if (props.goal.phase === 'active') return 'play'
  return 'clock'
})

const roundsLabel = computed(() => {
  const used = Number.isFinite(props.goal.roundsStarted) ? props.goal.roundsStarted : 0
  const cap = Number.isFinite(props.goal.maxGoalRounds) ? Number(props.goal.maxGoalRounds) : 0
  if (cap > 0) return `${used}/${cap} 轮`
  return used > 0 ? `${used} 轮` : ''
})
</script>

<template>
  <view class="cw-goal-card" :class="`is-${goal.phase || 'active'}`">
    <view class="cw-goal-head">
      <AppIcon :name="iconName" :size="14" :stroke-width="1.9" tone="muted" />
      <text class="cw-goal-title">进行中的目标</text>
      <text v-if="phaseLabel" class="cw-goal-phase">{{ phaseLabel }}</text>
      <text v-if="roundsLabel" class="cw-goal-rounds">{{ roundsLabel }}</text>
    </view>
    <text class="cw-goal-objective">{{ goal.objective }}</text>
    <text v-if="goal.blockedReason" class="cw-goal-blocked">{{ goal.blockedReason }}</text>
  </view>
</template>

<style scoped lang="scss">
.cw-goal-card {
  flex: none;
  margin: 0 24rpx 8rpx;
  padding: 12rpx 20rpx;
  border-radius: 18rpx;
  border: 1rpx solid rgba(11, 99, 240, 0.12);
  background: #f5f8ff;
}

/* 受阻时用暖色边框，和任务卡片区分开。 */
.cw-goal-card.is-blocked {
  border-color: rgba(240, 68, 56, 0.24);
  background: #fff6f5;
}

.cw-goal-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-height: 36rpx;
}

.cw-goal-title {
  font-size: 24rpx;
  color: #1f2a44;
  font-weight: 600;
}

.cw-goal-phase {
  flex: none;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  background: rgba(11, 99, 240, 0.1);
  font-size: 20rpx;
  color: #0b63f0;
}

.cw-goal-card.is-blocked .cw-goal-phase {
  background: rgba(240, 68, 56, 0.12);
  color: #d92d20;
}

.cw-goal-card.is-paused .cw-goal-phase,
.cw-goal-card.is-complete .cw-goal-phase {
  background: rgba(107, 122, 153, 0.14);
  color: #6b7a99;
}

.cw-goal-rounds {
  margin-left: auto;
  flex: none;
  font-size: 20rpx;
  color: #94a3b8;
}

.cw-goal-objective {
  margin-top: 6rpx;
  font-size: 22rpx;
  line-height: 1.5;
  color: #1f2a44;
  /* 目标通常是一行长文本，最多两行，超出省略。 */
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.cw-goal-blocked {
  display: block;
  margin-top: 4rpx;
  font-size: 20rpx;
  color: #d92d20;
}
</style>
