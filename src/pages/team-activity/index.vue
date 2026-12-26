<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import { fetchTeamAudit, type TeamAuditEntry } from '@/api/team'
import { useAppearance } from '@/services/appearance'
import { errorText } from '@/services/workbench-connection'
import { useSession } from '@/stores/session'
import { relativeTime } from '@/utils/format'
import { auditActionLabel, auditActorName, auditTargetLabel } from '@/utils/team-audit'

const { themeClass, fontClass } = useAppearance()
const session = useSession()

const entries = ref<TeamAuditEntry[]>([])
const loading = ref(true)
const error = ref('')

function timeText(iso: string): string {
  const stamp = Date.parse(iso)
  return Number.isFinite(stamp) ? relativeTime(iso) : ''
}

onLoad(() => {
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  const orgId = session.account?.personalOrgId ?? ''
  if (orgId === '') {
    loading.value = false
    error.value = '当前账号没有可查看的组织'
    return
  }
  loading.value = true
  error.value = ''
  try {
    entries.value = await fetchTeamAudit(orgId, 80)
  } catch (cause) {
    error.value = errorText(cause, '加载团队动态失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <view class="ta-page" :class="[themeClass, fontClass]">
    <view class="ta-head">
      <view class="ta-head-copy">
        <text class="ta-eyebrow">团队协作</text>
        <text class="ta-title">团队动态</text>
        <text class="ta-sub">{{ entries.length }} 条记录 · 成员、项目与工作项</text>
      </view>
      <view class="pw-icon-btn is-surface" role="button" aria-label="刷新团队动态" @tap="load">
        <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view v-if="loading" class="ta-empty">正在读取团队动态…</view>
    <view v-else-if="error" class="ta-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost ta-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="entries.length === 0" class="ta-empty">还没有团队动态</view>
    <view v-else class="ta-list">
      <view v-for="entry in entries" :key="entry.id" class="ta-item">
        <view class="ta-dot" />
        <view class="ta-copy">
          <text class="ta-action">{{ auditActionLabel(entry.action) }}</text>
          <text class="ta-meta">
            {{ auditActorName(entry) }} · {{ timeText(entry.createdAt) }}
            <template v-if="entry.targetId"> · {{ auditTargetLabel(entry.targetType) }} {{ entry.targetId }}</template>
          </text>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.ta-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.ta-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.ta-head-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.ta-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.ta-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.ta-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.ta-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.ta-item {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 22rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 26rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.ta-dot {
  flex: none;
  width: 14rpx;
  height: 14rpx;
  margin-top: 10rpx;
  border-radius: 50%;
  background: var(--primary);
}

.ta-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.ta-action {
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 650;
}

.ta-meta {
  color: var(--muted);
  font-size: var(--text-xs);
  overflow-wrap: anywhere;
}

.ta-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 60rpx 20rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.ta-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
