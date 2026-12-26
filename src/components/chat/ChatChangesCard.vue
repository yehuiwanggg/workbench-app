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
import ChatDiffViewer from './ChatDiffViewer.vue'

const props = defineProps<{
  /** 这一轮的文件改动；没有改动或还没拉到时为 null。 */
  changes: GatewayChangesSummary | null
  sessionId: string
  /** 普通会话可验收；子智能体只读页不显示验收按钮。 */
  reviewable?: boolean
}>()

const emit = defineEmits<{ reject: [feedback: string] }>()

const open = ref(false)
const accepted = ref(false)
const diffIndex = ref<number | null>(null)
const diffDisplay = ref('')

function openDiff(index: number, display: string): void {
  diffIndex.value = index
  diffDisplay.value = display
}

function closeDiff(): void {
  diffIndex.value = null
}

function accept(): void {
  if (accepted.value) return
  uni.showModal({
    title: '验收通过',
    content: '把这一轮改动标记为通过？不会自动提交或部署。',
    confirmText: '通过',
    success: (result) => {
      if (!result.confirm) return
      accepted.value = true
      uni.showToast({ title: '已标记通过', icon: 'none' })
    },
  })
}

function reject(): void {
  uni.showModal({
    title: '退回修改',
    editable: true,
    placeholderText: '写下需要修改的地方',
    confirmText: '退回',
    success: (result) => {
      if (!result.confirm) return
      const feedback = (result.content || '').trim()
      if (feedback === '') {
        uni.showToast({ title: '请填写修改意见', icon: 'none' })
        return
      }
      emit('reject', feedback)
    },
  })
}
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
      <view
        v-for="(file, index) in changes.files"
        :key="file.path"
        class="cw-changes-row"
        role="button"
        :aria-label="`查看 ${file.display} 的差异`"
        @tap="openDiff(index, file.display)"
      >
        <text class="cw-changes-path">{{ file.display }}</text>
        <text v-if="file.binary" class="cw-changes-counts">二进制</text>
        <text v-else-if="file.oversized" class="cw-changes-counts">过大</text>
        <text v-else class="cw-changes-counts">+{{ file.added }} −{{ file.deleted }}</text>
        <AppIcon name="chevron-right" :size="11" tone="faint" />
      </view>
    </scroll-view>
    <view v-if="reviewable" class="cw-review-actions">
      <view
        class="cw-review-btn is-ghost"
        :class="{ 'is-done': accepted }"
        role="button"
        @tap="accept"
      >
        {{ accepted ? '已通过' : '验收通过' }}
      </view>
      <view class="cw-review-btn is-warn" role="button" @tap="reject">退回修改</view>
    </view>
    <ChatDiffViewer
      v-if="diffIndex !== null"
      :visible="true"
      :session-id="sessionId"
      :seq="changes.seq"
      :index="diffIndex"
      :display="diffDisplay"
      @close="closeDiff"
    />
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
  font-size: var(--text-xs);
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

.cw-review-actions {
  display: flex;
  gap: 12rpx;
  margin-top: 10rpx;
  padding-top: 10rpx;
  border-top: 1rpx solid var(--line);
}

.cw-review-btn {
  flex: 1;
  min-height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  font-size: var(--text-xs);
  font-weight: 600;
}

.cw-review-btn.is-ghost {
  border: 1rpx solid var(--line-strong);
  background: var(--surface);
  color: var(--ink-2);
}

.cw-review-btn.is-ghost.is-done {
  border-color: var(--success);
  background: var(--success-soft);
  color: var(--success);
}

.cw-review-btn.is-warn {
  border: 1rpx solid var(--warm-border);
  background: var(--warm-soft);
  color: var(--warm-ink);
}
</style>
