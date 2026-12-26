<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import {
  addTeamMember,
  fetchTeam,
  removeTeamMember,
  updateTeamMemberRole,
  type TeamInfo,
  type TeamMember,
} from '@/api/team'
import { useAppearance } from '@/services/appearance'
import { errorText } from '@/services/workbench-connection'
import { useSession } from '@/stores/session'
import { canAddMembers, canManageMember, teamRoleLabel } from '@/utils/team'

const { themeClass, fontClass } = useAppearance()
const session = useSession()

const orgId = ref('')
const team = ref<TeamInfo | null>(null)
const loading = ref(true)
const error = ref('')
const busy = ref(false)
const username = ref('')
const newRole = ref<'admin' | 'member'>('member')

const myUserId = computed(() => session.account?.id ?? '')
const myRole = computed(() => team.value?.myRole ?? 'member')
const canAdd = computed(() => canAddMembers(myRole.value))
const members = computed(() => team.value?.members ?? [])

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

function openActivity(): void {
  uni.navigateTo({ url: '/pages/team-activity/index' })
}

onLoad(() => {
  orgId.value = session.account?.personalOrgId ?? ''
  if (orgId.value === '') {
    loading.value = false
    error.value = '当前账号没有可管理的组织'
    return
  }
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    team.value = await fetchTeam(orgId.value)
  } catch (cause) {
    error.value = errorText(cause, '加载成员失败')
  } finally {
    loading.value = false
  }
}

async function add(): Promise<void> {
  const name = username.value.trim()
  if (name === '') {
    toast('输入要添加的账号用户名')
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    await addTeamMember(orgId.value, { username: name, role: newRole.value })
    username.value = ''
    toast('已添加成员')
    await load()
  } catch (cause) {
    toast(errorText(cause, '添加失败'))
  } finally {
    busy.value = false
  }
}

function canManage(member: TeamMember, nextRole?: 'admin' | 'member'): boolean {
  return canManageMember({
    myRole: myRole.value,
    myUserId: myUserId.value,
    targetUserId: member.userId,
    targetRole: member.role,
    ...(nextRole ? { nextRole } : {}),
  })
}

async function toggleRole(member: TeamMember): Promise<void> {
  if (busy.value) return
  const next = member.role === 'admin' ? 'member' : 'admin'
  if (!canManage(member, next)) return
  busy.value = true
  try {
    await updateTeamMemberRole(orgId.value, member.userId, next)
    toast(next === 'admin' ? '已设为管理员' : '已设为成员')
    await load()
  } catch (cause) {
    toast(errorText(cause, '修改角色失败'))
  } finally {
    busy.value = false
  }
}

function confirmRemove(member: TeamMember): void {
  if (busy.value) return
  const self = member.userId === myUserId.value
  uni.showModal({
    title: self ? '退出组织' : '移除成员',
    content: self
      ? '退出后将看不到这个组织的成员和共享内容。'
      : `移除「${member.displayName || member.username}」？对方将失去这个组织的访问权限。`,
    confirmText: self ? '退出' : '移除',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busy.value = true
      try {
        await removeTeamMember(orgId.value, member.userId)
        toast(self ? '已退出组织' : '已移除')
        if (self) {
          uni.navigateBack()
          return
        }
        await load()
      } catch (cause) {
        toast(errorText(cause, '移除失败'))
      } finally {
        busy.value = false
      }
    },
  })
}
</script>

<template>
  <view class="team-page" :class="[themeClass, fontClass]">
    <view class="team-head">
      <view class="team-head-copy">
        <text class="team-eyebrow">团队协作</text>
        <text class="team-title">{{ team?.org.name || '团队成员' }}</text>
        <text class="team-sub">我的角色：{{ teamRoleLabel(myRole) }} · {{ members.length }} 人</text>
      </view>
      <view class="team-head-actions">
        <view v-if="canAdd" class="pw-icon-btn is-surface" role="button" aria-label="团队动态" @tap="openActivity">
          <AppIcon name="clock" :size="19" :stroke-width="2" tone="ink2" />
        </view>
        <view class="pw-icon-btn is-surface" role="button" aria-label="刷新成员" @tap="load">
          <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
        </view>
      </view>
    </view>

    <view v-if="canAdd" class="team-card">
      <text class="team-card-title">添加成员</text>
      <text class="team-card-hint">输入对方在本控制面的账号用户名；添加后对方可看到这个组织下的共享内容。</text>
      <view class="team-add-row">
        <input
          v-model="username"
          class="team-input"
          type="text"
          placeholder="账号用户名"
          confirm-type="done"
          @confirm="add"
        />
        <view class="team-role-chips">
          <view
            class="team-role-chip"
            :class="{ 'is-active': newRole === 'member' }"
            role="button"
            @tap="newRole = 'member'"
          >
            成员
          </view>
          <view
            class="team-role-chip"
            :class="{ 'is-active': newRole === 'admin' }"
            role="button"
            @tap="newRole = 'admin'"
          >
            管理员
          </view>
        </view>
      </view>
      <view class="pw-btn is-primary team-add-btn" :class="{ 'is-disabled': busy }" role="button" @tap="add">
        {{ busy ? '处理中…' : '添加成员' }}
      </view>
    </view>

    <view v-if="loading" class="team-empty">正在读取成员…</view>
    <view v-else-if="error" class="team-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost team-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else class="team-list">
      <view v-for="member in members" :key="member.userId" class="team-member">
        <view class="team-avatar">{{ (member.displayName || member.username || '?').slice(0, 1).toUpperCase() }}</view>
        <view class="team-member-copy">
          <view class="team-member-name-row">
            <text class="team-member-name">{{ member.displayName || member.username }}</text>
            <text class="team-role-badge" :class="`is-${member.role}`">{{ teamRoleLabel(member.role) }}</text>
            <text v-if="member.userId === myUserId" class="team-me-badge">我</text>
          </view>
          <text class="team-member-sub">@{{ member.username }}</text>
        </view>
        <view class="team-member-actions">
          <template v-if="member.role !== 'owner' && member.userId !== myUserId">
            <view
              v-if="canManage(member, member.role === 'admin' ? 'member' : 'admin')"
              class="team-action"
              role="button"
              @tap="toggleRole(member)"
            >
              {{ member.role === 'admin' ? '设为成员' : '设为管理员' }}
            </view>
            <view
              v-if="canManage(member)"
              class="team-action is-danger"
              role="button"
              @tap="confirmRemove(member)"
            >
              移除
            </view>
          </template>
          <view
            v-else-if="member.userId === myUserId && member.role !== 'owner'"
            class="team-action is-danger"
            role="button"
            @tap="confirmRemove(member)"
          >
            退出组织
          </view>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.team-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.team-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.team-head-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.team-head-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.team-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.team-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.team-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.team-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-bottom: 24rpx;
  padding: 26rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.team-card-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.team-card-hint {
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.team-add-row {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.team-input {
  width: 100%;
  height: 84rpx;
  padding: 0 24rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
}

.team-role-chips {
  display: flex;
  gap: 12rpx;
}

.team-role-chip {
  min-height: 60rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 26rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-sm);
}

.team-role-chip.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.team-add-btn {
  min-height: 80rpx;
  font-size: var(--text-base);
}

.team-add-btn.is-disabled {
  opacity: 0.5;
}

.team-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.team-member {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 22rpx 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.team-avatar {
  flex: none;
  width: 72rpx;
  height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  font-size: var(--text-base);
  font-weight: 650;
}

.team-member-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.team-member-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
}

.team-member-name {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.team-role-badge {
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
}

.team-role-badge.is-owner {
  background: var(--primary-soft);
  color: var(--primary);
}

.team-role-badge.is-admin {
  background: var(--warm-soft);
  color: var(--warm-ink);
}

.team-me-badge {
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  background: var(--success-soft);
  color: var(--success);
  font-size: var(--text-xs);
}

.team-member-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.team-member-actions {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8rpx;
}

.team-action {
  min-height: 48rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 18rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 14rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.team-action.is-danger {
  border-color: rgba(220, 38, 38, 0.25);
  background: var(--red-soft);
  color: var(--red);
}

.team-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 60rpx 20rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.team-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
