<script setup lang="ts">
import AppIcon from './AppIcon.vue'

defineProps<{
  title: string
  subtitle: string
  online?: boolean
  subagentTotal?: number
  subagentRunning?: number
}>()

const emit = defineEmits<{
  back: []
  project: []
  more: []
  subagents: []
}>()
</script>

<template>
  <view class="cw-head">
    <view class="cw-back" role="button" aria-label="返回" @tap="emit('back')">
      <AppIcon name="arrow-left" :size="19" :stroke-width="2" tone="ink" />
    </view>
    <view class="cw-headtext">
      <text class="cw-title">{{ title }}</text>
      <view class="cw-sub" role="button" @tap="emit('project')">
        <view class="cw-online" :class="{ 'is-off': online === false }" />
        <text class="cw-sub-text">{{ subtitle }}</text>
        <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
      </view>
    </view>
    <view
      v-if="(subagentTotal ?? 0) > 0"
      class="cw-agent"
      :class="{ 'is-running': (subagentRunning ?? 0) > 0 }"
      role="button"
      aria-label="子智能体"
      @tap="emit('subagents')"
    >
      <AppIcon name="team" :size="18" :stroke-width="1.9" tone="muted" />
      <text v-if="(subagentRunning ?? 0) > 0" class="cw-agent-badge">{{ subagentRunning }}</text>
    </view>
    <view class="cw-more" role="button" aria-label="更多" @tap="emit('more')">
      <AppIcon name="more" :size="19" tone="muted" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 12rpx 20rpx 14rpx 16rpx;
  border-bottom: 1rpx solid var(--line);
  background: var(--surface-translucent);
  backdrop-filter: blur(24px);
}

.cw-back {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--ink);
  background: var(--surface);
  border: 1rpx solid var(--line);
}

.cw-back:active {
  background: var(--surface-2);
}

.cw-headtext {
  flex: 1;
  min-width: 0;
}

.cw-title {
  display: block;
  overflow: hidden;
  color: var(--ink);
  font-size: var(--text-md);
  font-weight: 650;
  line-height: 42rpx;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-sub {
  display: flex;
  align-items: center;
  gap: 7rpx;
  min-height: 38rpx;
  margin-top: 1rpx;
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 32rpx;
  min-width: 0;
}

.cw-sub-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-online {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 4rpx var(--success-soft);
  flex: none;
}

.cw-online.is-off {
  background: var(--faint);
  box-shadow: 0 0 0 4rpx var(--surface-3);
}

.cw-more {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--muted);
}

.cw-agent {
  position: relative;
  width: 64rpx;
  height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

/* 有子智能体在跑：图标外圈呼吸扩散，折叠状态下也能看出后台还在执行。 */
.cw-agent.is-running::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 56rpx;
  height: 56rpx;
  margin: -28rpx 0 0 -28rpx;
  border-radius: 50%;
  border: 2rpx solid rgba(11, 99, 240, 0.42);
  animation: cw-agent-ring 1.6s ease-out infinite;
  pointer-events: none;
}

@keyframes cw-agent-ring {
  0% {
    transform: scale(0.72);
    opacity: 0.9;
  }
  70% {
    transform: scale(1.2);
    opacity: 0;
  }
  100% {
    transform: scale(1.2);
    opacity: 0;
  }
}

.cw-agent-badge {
  position: absolute;
  top: 8rpx;
  right: 2rpx;
  min-width: 26rpx;
  height: 26rpx;
  padding: 0 6rpx;
  border-radius: 13rpx;
  background: var(--primary, #0b63f0);
  color: #ffffff;
  font-size: var(--text-2xs);
  line-height: 26rpx;
  text-align: center;
}

.cw-more:active {
  background: var(--surface-2);
}
</style>
