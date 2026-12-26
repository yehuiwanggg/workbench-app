<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { getGatewayChangesDiff, type GatewayFileDiff } from '@/api/gateway'
import { errorText } from '@/services/workbench-connection'

/**
 * 单个改动文件的只读对比：从桥的 workspaceChanges.diff 按需拉取，
 * 显示统一 diff 行（+ 新增 / - 删除 / 空格上下文），长文件由桥截断。
 */
const props = defineProps<{
  visible: boolean
  sessionId: string
  seq: number
  index: number
  display: string
}>()

const emit = defineEmits<{ close: [] }>()

const loading = ref(false)
const error = ref('')
const diff = ref<GatewayFileDiff | null>(null)
let token = 0

function lineClass(line: string): string {
  if (line.startsWith('+')) return 'is-add'
  if (line.startsWith('-')) return 'is-del'
  return 'is-context'
}

async function load(): Promise<void> {
  const current = ++token
  diff.value = null
  error.value = ''
  if (props.sessionId === '' || props.seq < 0 || props.index < 0) return
  loading.value = true
  try {
    const result = await getGatewayChangesDiff(props.sessionId, props.seq, props.index)
    if (current !== token) return
    diff.value = result
  } catch (cause) {
    if (current !== token) return
    error.value = errorText(cause, '读取文件对比失败')
  } finally {
    if (current === token) loading.value = false
  }
}

watch(
  () => [props.visible, props.sessionId, props.seq, props.index] as const,
  ([visible]) => {
    if (visible) void load()
    else {
      token += 1
      diff.value = null
      error.value = ''
    }
  },
)
</script>

<template>
  <view v-if="visible" class="diff-mask" @tap="emit('close')">
    <view class="diff-sheet" role="dialog" aria-label="文件对比" @tap.stop>
      <view class="diff-head">
        <view class="diff-head-copy">
          <text class="diff-title">{{ diff?.display || display }}</text>
          <text v-if="diff?.kind === 'text'" class="diff-sub">
            {{ diff.before ? '' : '新增文件 · ' }}{{ diff.after ? '' : '已删除 · ' }}
            {{ diff.coarse ? '差异过大，按整文件替换显示' : `${diff.hunks.length} 个差异片段` }}
            {{ diff.truncated ? ' · 已截断' : '' }}
          </text>
        </view>
        <view class="diff-close" role="button" aria-label="关闭对比" @tap="emit('close')">
          <AppIcon name="x" :size="16" tone="muted" />
        </view>
      </view>

      <view v-if="loading" class="diff-state">正在读取对比…</view>
      <view v-else-if="error" class="diff-state is-error">{{ error }}</view>
      <view v-else-if="diff?.kind === 'binary'" class="diff-state">二进制文件，不显示行级对比</view>
      <view v-else-if="diff?.kind === 'oversized'" class="diff-state">文件过大，不显示行级对比</view>
      <view v-else-if="!diff || diff.hunks.length === 0" class="diff-state">没有可见的行级差异</view>
      <scroll-view v-else class="diff-body" scroll-y>
        <template v-for="(hunk, hunkIndex) in diff.hunks" :key="hunkIndex">
          <view class="diff-hunk-head">
            @@ -{{ hunk.oldStart }},{{ hunk.oldLines }} +{{ hunk.newStart }},{{ hunk.newLines }} @@
          </view>
          <view
            v-for="(line, lineIndex) in hunk.lines"
            :key="lineIndex"
            class="diff-line"
            :class="lineClass(line)"
          >
            <text class="diff-line-text">{{ line === '' ? ' ' : line }}</text>
          </view>
        </template>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.diff-mask {
  position: fixed;
  inset: 0;
  z-index: 300;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(2, 6, 23, 0.5);
}

.diff-sheet {
  width: 100%;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
  border-radius: 32rpx 32rpx 0 0;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.diff-head {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  margin-bottom: 16rpx;
}

.diff-head-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.diff-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow-wrap: anywhere;
}

.diff-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.diff-close {
  flex: none;
  width: 56rpx;
  height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface-2);
}

.diff-state {
  padding: 40rpx 16rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  text-align: center;
}

.diff-state.is-error {
  color: var(--red);
}

.diff-body {
  flex: 1;
  min-height: 120rpx;
  max-height: 64vh;
  border: 1rpx solid var(--line);
  border-radius: 18rpx;
  background: var(--surface-2);
}

.diff-hunk-head {
  padding: 8rpx 14rpx;
  background: var(--surface-3);
  color: var(--muted);
  font-family: var(--mono);
  font-size: var(--text-xs);
}

.diff-line {
  padding: 2rpx 14rpx;
  font-family: var(--mono);
  font-size: var(--text-xs);
  line-height: 1.55;
}

.diff-line-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.diff-line.is-add {
  background: rgba(18, 183, 106, 0.12);
  color: var(--success);
}

.diff-line.is-del {
  background: rgba(220, 38, 38, 0.1);
  color: var(--red);
}

.diff-line.is-context {
  color: var(--ink-2);
}
</style>
