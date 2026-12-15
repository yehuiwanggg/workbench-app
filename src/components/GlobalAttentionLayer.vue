<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChatApproval from '@/components/ChatApproval.vue'
import ChatQuestion from '@/components/ChatQuestion.vue'
import type { GatewayAnswer } from '@/api/gateway'
import { useAttentionCenter } from '@/stores/attentions'

/**
 * 全局提问/审批宿主：挂在会话首页和会话详情页，不管当前停在哪个页面/会话，
 * 只要有任一后台会话在等提问或授权，就弹出卡片并标明来自哪个会话。
 */
const props = defineProps<{
  /** 当前会话详情页的 sessionId；会话首页不传。 */
  currentSessionId?: string
}>()

const { current, currentTitle, pendingCount, busyId, answer, decide } = useAttentionCenter()
const instance = getCurrentInstance()
const questionMaxHeight = ref(0)
const questionCardStyle = computed(() =>
  questionMaxHeight.value > 0 ? { maxHeight: `${questionMaxHeight.value}px` } : {},
)

function measureQuestionCard(): void {
  if (!current.value) return
  void nextTick(() => {
    try {
      // 栈里可能同时有两个页面实例，必须限定在当前组件内量取。
      const query = instance?.proxy ? uni.createSelectorQuery().in(instance.proxy) : uni.createSelectorQuery()
      query
        .select('.cw-question-layer')
        .boundingClientRect((result) => {
          const rect = Array.isArray(result) ? result[0] : result
          const height = rect && typeof rect.height === 'number' ? rect.height : 0
          if (height <= 0) return
          const info = uni.getSystemInfoSync()
          const rpx = (info.windowWidth || 375) / 750
          const safe = (info as { safeAreaInsets?: { bottom?: number } }).safeAreaInsets?.bottom ?? 0
          // 预留来源条和底部内边距，卡片本身在内部滚动。
          questionMaxHeight.value = Math.max(200, Math.floor(height - 120 * rpx - safe))
        })
        .exec()
    } catch {
      // 页面还没布局完成时忽略，下一次键盘/窗口变化会重新量。
    }
  })
}

watch(
  () => current.value?.id,
  (id) => {
    if (id) measureQuestionCard()
    else questionMaxHeight.value = 0
  },
)

const showOpen = computed(() => {
  const item = current.value
  if (!item || item.sessionId === '') return false
  return item.sessionId !== (props.currentSessionId ?? '')
})

function openCurrentSession(): void {
  const item = current.value
  if (!item || item.sessionId === '') return
  const url = `/pages/session/index?id=${encodeURIComponent(item.sessionId)}`
  // 已经在一个会话页里时直接替换，避免会话页越压越深；从首页进入用 navigateTo 保留返回。
  if (props.currentSessionId !== undefined) uni.redirectTo({ url })
  else uni.navigateTo({ url })
}

function submitQuestion(answers: GatewayAnswer[]): void {
  const item = current.value
  if (item) void answer(item.id, answers)
}

function submitApproval(decision: 'allow' | 'reject' | 'cancel'): void {
  const item = current.value
  if (item) void decide(item.id, decision)
}

let keyboardHandler: ((result: { height: number }) => void) | null = null
let resizeHandler: (() => void) | null = null

onMounted(() => {
  if (typeof uni.onKeyboardHeightChange === 'function') {
    keyboardHandler = (result) => {
      if (result.height > 0 && current.value) measureQuestionCard()
    }
    uni.onKeyboardHeightChange(keyboardHandler)
  }
  if (typeof uni.onWindowResize === 'function') {
    resizeHandler = () => {
      if (current.value) measureQuestionCard()
    }
    uni.onWindowResize(resizeHandler)
  }
})

onUnmounted(() => {
  if (keyboardHandler && typeof uni.offKeyboardHeightChange === 'function') {
    uni.offKeyboardHeightChange(keyboardHandler)
  }
  if (resizeHandler && typeof uni.offWindowResize === 'function') {
    uni.offWindowResize(resizeHandler)
  }
})
</script>

<template>
  <view v-if="current" class="cw-question-layer">
    <view class="cw-question-mask" />
    <view class="cw-question-slot">
      <view class="cw-attention-head">
        <view class="cw-attention-source">
          <AppIcon name="message" :size="13" :stroke-width="2" tone="muted" />
          <text class="cw-attention-source-text">{{ currentTitle }}</text>
        </view>
        <view class="cw-attention-tools">
          <text v-if="pendingCount > 1" class="cw-attention-count">共 {{ pendingCount }} 项</text>
          <view
            v-if="showOpen"
            class="cw-attention-open"
            role="button"
            aria-label="打开待处理项所在会话"
            @tap="openCurrentSession"
          >
            <text>查看会话</text>
            <AppIcon name="chevron-right" :size="12" :stroke-width="2" tone="primary" />
          </view>
        </view>
      </view>
      <ChatQuestion
        v-if="current.kind === 'question'"
        :key="current.id"
        :style="questionCardStyle"
        :questions="current.questions"
        :busy="busyId !== ''"
        @submit="submitQuestion"
      />
      <ChatApproval
        v-else
        :key="current.id"
        :style="questionCardStyle"
        :attention="current"
        :busy="busyId !== ''"
        @decide="submitApproval"
      />
    </view>
  </view>
</template>

<style scoped lang="scss">
/* 问答/授权弹层：从底部铺满内容区，卡片高度按实际可视高度限制，内部自己滚动。 */
.cw-question-layer {
  position: absolute;
  inset: 0;
  z-index: 55;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  pointer-events: none;
}

.cw-question-mask {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.26);
  pointer-events: auto;
}

.cw-question-slot {
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  box-sizing: border-box;
  padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
  pointer-events: auto;
}

.cw-attention-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  min-height: 48rpx;
  margin-bottom: 12rpx;
  padding: 0 8rpx;
}

.cw-attention-source {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.cw-attention-source-text {
  min-width: 0;
  overflow: hidden;
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-attention-tools {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.cw-attention-count {
  color: var(--muted);
  font-size: var(--text-xs);
}

.cw-attention-open {
  display: flex;
  align-items: center;
  gap: 2rpx;
  min-height: 44rpx;
  color: var(--primary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.cw-attention-open:active {
  opacity: 0.7;
}
</style>
