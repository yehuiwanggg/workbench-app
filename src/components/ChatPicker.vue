<script setup lang="ts">
import AppIcon from './AppIcon.vue'

export interface PickerOption {
  value: string
  label: string
  description?: string
  /** 分组名（模型按 provider 分组），相同分组只画一次组标题。 */
  group?: string
}

const props = defineProps<{
  visible: boolean
  title: string
  options: PickerOption[]
  current: string
}>()

const emit = defineEmits<{
  close: []
  select: [value: string]
}>()

// 分组标题只在组的第一项出现；没有 group 的列表（比如权限）保持平铺。
function showsGroup(index: number): boolean {
  const option = props.options[index]
  if (!option?.group) return false
  return index === 0 || props.options[index - 1]?.group !== option.group
}
</script>

<template>
  <view v-if="visible" class="ck-layer">
    <view class="ck-scrim" aria-hidden="true" @tap="emit('close')" />
    <view class="ck-sheet">
      <view class="ck-head">
        <text>{{ title }}</text>
        <view class="pw-icon-btn" role="button" aria-label="关闭" @tap="emit('close')">
          <AppIcon name="x" :size="18" :stroke-width="2" tone="ink2" />
        </view>
      </view>
      <view class="ck-body">
        <view v-if="options.length === 0" class="ck-empty">暂无可选项</view>
        <template v-for="(option, index) in options" :key="option.value">
          <text v-if="showsGroup(index)" class="ck-group">{{ option.group }}</text>
          <view
            class="ck-row"
            :class="{ 'is-current': option.value === current }"
            role="button"
            @tap="emit('select', option.value)"
          >
            <view class="ck-row-main">
              <text class="ck-row-label">{{ option.label }}</text>
              <text v-if="option.description" class="ck-row-desc">{{ option.description }}</text>
            </view>
            <AppIcon
              v-if="option.value === current"
              name="check"
              :size="16"
              :stroke-width="2.4"
              tone="green"
            />
          </view>
        </template>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.ck-layer {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
}

.ck-scrim {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(13, 20, 33, 0.38);
  backdrop-filter: blur(3rpx);
}

.ck-sheet {
  position: absolute;
  left: 0;
  right: 0;
  /* 像一张浮起来的卡片而不是贴着屏幕底边：底部留出安全区，列表末尾不会被裁成一条线。 */
  bottom: calc(24rpx + env(safe-area-inset-bottom));
  max-height: 74vh;
  display: flex;
  flex-direction: column;
  padding: 20rpx 28rpx 28rpx;
  border-radius: 40rpx;
  background: var(--surface);
  box-shadow: 0 -24rpx 80rpx rgba(15, 23, 42, 0.16);
  animation: ck-in 180ms ease-out;
}

/* 模型数量可能远超一屏，列表必须在 sheet 内部滚动，不能把底部选项顶出屏幕。
 * 用普通 view + overflow 而不是 scroll-view：app-vue 里 scroll-view 只给 flex 高度时
 * 不会真正滚动（实测滑不动、后面的模型看不到）。 */
.ck-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-bottom: 8rpx;
}

.ck-group {
  display: block;
  padding: 16rpx 4rpx 10rpx;
  color: var(--muted);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.ck-group:first-child {
  padding-top: 4rpx;
}

@keyframes ck-in {
  from {
    transform: translateY(40rpx);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ck-sheet {
    animation: none;
  }
}

.ck-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 0 4rpx 20rpx;
}

.ck-head text {
  font-size: var(--text-lg);
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.ck-row {
  min-height: 112rpx;
  display: flex;
  align-items: center;
  gap: 20rpx;
  width: 100%;
  margin-bottom: 10rpx;
  padding: 20rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 24rpx;
  background: var(--surface-2);
}

.ck-row:active {
  background: var(--surface-3);
}

.ck-empty {
  padding: 56rpx 0;
  text-align: center;
  color: var(--muted);
  font-size: var(--text-xs);
}

.ck-row.is-current {
  border-color: rgba(22, 119, 255, 0.32);
  background: rgba(22, 119, 255, 0.06);
}

.ck-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.ck-row-label {
  display: block;
  max-width: 100%;
  overflow: hidden;
  font-size: var(--text-sm);
  font-weight: 550;
  color: var(--ink);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ck-row-desc {
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--muted);
}
</style>