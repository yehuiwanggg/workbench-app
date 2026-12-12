<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'

const props = defineProps<{
  text: string
  running?: boolean
}>()

const expanded = ref(false)

function cleanLine(value: string): string {
  return value
    .replace(/\*\*/g, '')
    .replace(/^[\s>*#-]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function firstLine(value: string): string {
  const line = value.split('\n').find((item) => cleanLine(item) !== '')
  return line ? cleanLine(line).slice(0, 80) : ''
}

/**
 * DSH 的折叠行只露一行摘要：运行中取最新完成段落的开头，结束后取正文首行。
 * 这里保持同样规则，展开后才显示完整思考正文。
 */
function latestCompletedParagraphFirstLine(value: string): string {
  const paragraphs = value
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
  for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
    const line = firstLine(paragraphs[index] ?? '')
    if (line !== '') return line
  }
  return ''
}

const summary = computed(() => {
  if (props.text.trim() === '') return ''
  return props.running ? latestCompletedParagraphFirstLine(props.text) : firstLine(props.text)
})
</script>

<template>
  <view class="cw-reasoning" :class="{ 'is-running': running }">
    <view
      class="cw-reasoning-head"
      role="button"
      :aria-expanded="expanded"
      aria-label="展开或收起思考过程"
      @tap="expanded = !expanded"
    >
      <view class="cw-reasoning-mark">
        <AppIcon name="sparkle" :size="11" :stroke-width="2" tone="primary" />
      </view>
      <text class="cw-reasoning-title">思考</text>
      <text v-if="summary" class="cw-reasoning-sep">·</text>
      <text v-if="summary" class="cw-reasoning-summary">{{ summary }}</text>
      <text v-if="running" class="cw-reasoning-live">思考中</text>
      <AppIcon
        class="cw-reasoning-chevron"
        :name="expanded ? 'chevron-up' : 'chevron-down'"
        :size="12"
        :stroke-width="2"
        tone="faint"
      />
    </view>
    <view v-if="expanded" class="cw-reasoning-body">
      <ChatMarkdown :text="text" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-reasoning {
  margin: 0 0 14rpx;
  border-radius: 16rpx;
}

.cw-reasoning-head {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-height: 52rpx;
  padding: 0 2rpx;
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.cw-reasoning-head:active {
  opacity: 0.7;
}

.cw-reasoning-mark {
  width: 28rpx;
  height: 28rpx;
  border-radius: 9rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary-soft);
}

.cw-reasoning-title {
  flex: none;
  color: var(--ink-2);
  font-weight: 600;
}

.cw-reasoning-sep {
  flex: none;
  color: var(--faint);
}

.cw-reasoning-summary {
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cw-reasoning-live {
  flex: none;
  margin-left: 2rpx;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 10px;
  line-height: 18px;
}

.cw-reasoning-chevron {
  margin-left: auto;
}

.cw-reasoning-body {
  /* DSH 展开态是正文流，不再套一层卡片；保持和折叠行同一视觉层级。 */
  margin: 2rpx 0 14rpx 36rpx;
  padding: 0;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.75;
}

.cw-reasoning-body :deep(p) {
  margin: 0 0 10rpx;
}

.cw-reasoning-body :deep(p:last-child) {
  margin-bottom: 0;
}
</style>
