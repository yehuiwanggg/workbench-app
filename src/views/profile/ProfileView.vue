<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppLockSettings from '@/components/AppLockSettings.vue'
import { checkForUpdate, getAppVersion, loadReleaseNotes } from '@/services/app-update'
import { currentBinding, listBindings } from '@/services/bindings'
import { workbenchLabel } from '@/services/workbench-alias'
import { signOut, useSession } from '@/stores/session'
import { useAppearanceState, type FontScale, type ThemePreference } from '@/services/appearance'
import type { TabKey } from '@/types/navigation'

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{ navigate: [tab: TabKey] }>()

const session = useSession()
const { appearance, setTheme, setFontScale } = useAppearanceState()
const busy = ref(false)
const boundCount = ref(listBindings().length)
const boundName = ref('')

function readBoundName(): string {
  const binding = currentBinding()
  return binding ? workbenchLabel(binding.id, binding.name, binding.id) : ''
}

boundName.value = readBoundName()
const appVersion = getAppVersion()

const displayName = computed(
  () => session.account?.displayName || session.account?.username || 'yyy',
)
const initial = computed(() => displayName.value.slice(0, 1).toUpperCase())
const workbenchValue = computed(() => `${boundCount.value} 台`)
const workbenchName = computed(() => boundName.value || '未配对')

const themeOptions: Array<{ id: ThemePreference; label: string }> = [
  { id: 'system', label: '跟随系统' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
]
const fontOptions: Array<{ id: FontScale; label: string }> = [
  { id: 'small', label: '小' },
  { id: 'normal', label: '标准' },
  { id: 'large', label: '大' },
]

function chooseTheme(theme: ThemePreference): void {
  if (appearance.value.theme === theme) return
  setTheme(theme)
}

function chooseFontScale(fontScale: FontScale): void {
  if (appearance.value.fontScale === fontScale) return
  setFontScale(fontScale)
}

function refresh(): void {
  boundCount.value = listBindings().length
  boundName.value = readBoundName()
}

onMounted(refresh)
watch(() => props.active, (active) => {
  if (active) refresh()
})

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

function checkUpdate(): void {
  void checkForUpdate({ manual: true })
}

function openTeam(): void {
  uni.navigateTo({ url: '/pages/team/index' })
}

function openTeamProjects(): void {
  uni.navigateTo({ url: '/pages/team-projects/index' })
}

function openQueuedTasks(): void {
  uni.navigateTo({ url: '/pages/queued-tasks/index' })
}

function openNotifySettings(): void {
  uni.navigateTo({ url: '/pages/settings/notify/index' })
}

async function showAbout(): Promise<void> {
  const current = appVersion.versionName
  try {
    const latest = await loadReleaseNotes()
    if (latest === null) {
      uni.showModal({
        title: '关于 Workbench',
        content: `当前版本：${current}\n还没有发布记录`,
        showCancel: false,
        confirmText: '知道了',
      })
      return
    }
    const lines = [
      `当前版本：${current}`,
      `最新版本：${latest.versionName}（${latest.versionCode}）`,
      ...(latest.changelog.length > 0 ? ['', '更新说明：', ...latest.changelog.slice(0, 8)] : []),
    ]
    uni.showModal({
      title: '关于 Workbench',
      content: lines.join('\n'),
      showCancel: false,
      confirmText: '知道了',
    })
  } catch {
    uni.showModal({
      title: '关于 Workbench',
      content: `当前版本：${current}\n暂时无法获取更新说明`,
      showCancel: false,
      confirmText: '知道了',
    })
  }
}

function confirmLogout(): void {
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新登录才能查看工作台，配对关系会保留。',
    confirmText: '退出',
    confirmColor: '#dc2626',
    success: async (res) => {
      if (!res.confirm || busy.value) return
      busy.value = true
      try {
        await signOut()
        uni.reLaunch({ url: '/pages/login/index' })
      } finally {
        busy.value = false
      }
    },
  })
}

function switchAccount(): void {
  // 切换账号必须先清掉本地登录态，否则登录页 onShow 会立刻把用户弹回会话页。
  uni.showModal({
    title: '切换账号',
    content: '退出后，本账号的配对仅在重新登录该账号时恢复。',
    confirmText: '切换',
    success: async (res) => {
      if (!res.confirm || busy.value) return
      busy.value = true
      try {
        await signOut()
        uni.reLaunch({ url: '/pages/login/index' })
      } finally {
        busy.value = false
      }
    },
  })
}

defineExpose({ refresh })
</script>

<template>
  <view class="pw-page with-tabbar">
    <view class="pw-profile-head"><text>我的</text></view>

    <view class="pw-profile-card">
      <view class="pw-avatar">{{ initial }}</view>
      <view class="pw-profile-copy">
        <text class="pw-profile-name">{{ displayName }}</text>
        <text class="pw-profile-sub">{{ workbenchName }}</text>
      </view>
      <view class="profile-count">
        <text class="profile-count-value">{{ boundCount }}</text>
        <text class="profile-count-label">工作台</text>
      </view>
    </view>

    <view class="pw-settings-card profile-settings">
      <view class="appearance-row">
        <view class="pw-row-main"><text class="pw-row-title">主题</text></view>
        <view class="segmented">
          <view
            v-for="item in themeOptions"
            :key="item.id"
            class="segmented-item"
            :class="{ 'is-active': appearance.theme === item.id }"
            role="button"
            @tap="chooseTheme(item.id)"
          >
            {{ item.label }}
          </view>
        </view>
      </view>
      <view class="appearance-row">
        <view class="pw-row-main"><text class="pw-row-title">字体大小</text></view>
        <view class="segmented">
          <view
            v-for="item in fontOptions"
            :key="item.id"
            class="segmented-item"
            :class="{ 'is-active': appearance.fontScale === item.id }"
            role="button"
            @tap="chooseFontScale(item.id)"
          >
            {{ item.label }}
          </view>
        </view>
      </view>
      <view class="pw-row" role="button" @tap="emit('navigate', 'workbenches')">
        <view class="pw-row-icon"><AppIcon name="monitor" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">工作台</text></view>
        <text class="pw-row-value">{{ workbenchValue }}</text>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="openTeam">
        <view class="pw-row-icon"><AppIcon name="team" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">团队成员</text></view>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="openTeamProjects">
        <view class="pw-row-icon"><AppIcon name="folder" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">团队项目</text></view>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="openQueuedTasks">
        <view class="pw-row-icon"><AppIcon name="clock" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">离线任务队列</text></view>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="openNotifySettings">
        <view class="pw-row-icon"><AppIcon name="bell" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">通知设置</text></view>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <AppLockSettings />
      <view class="pw-row" role="button" @tap="showAbout">
        <view class="pw-row-icon"><AppIcon name="info" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">关于 Workbench</text></view>
        <text class="pw-row-value">{{ appVersion.versionName }}</text>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="checkUpdate">
        <view class="pw-row-icon"><AppIcon name="refresh" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">检查更新</text></view>
        <text class="pw-row-value">{{ appVersion.versionName }}</text>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
      <view class="pw-row" role="button" @tap="switchAccount">
        <view class="pw-row-icon"><AppIcon name="user" :size="20" tone="primary" /></view>
        <view class="pw-row-main"><text class="pw-row-title">切换账号</text></view>
        <AppIcon name="chevron-right" :size="15" tone="faint" />
      </view>
    </view>

    <view class="pw-settings-card logout-card">
      <view class="pw-row pw-danger-row" role="button" @tap="confirmLogout">
        <text class="pw-row-title">退出登录</text>
      </view>
    </view>

    <text class="version-note">Workbench for Mobile · {{ appVersion.versionName }}</text>
  </view>
</template>

<style scoped lang="scss">
.profile-settings {
  margin-top: 24rpx;
}

.profile-count {
  flex: none;
  min-width: 96rpx;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2rpx;
  padding-right: 4rpx;
}

.profile-count-value {
  color: #fff;
  font-size: var(--text-lg);
  font-weight: 700;
  line-height: 1.1;
}

.profile-count-label {
  color: rgba(255, 255, 255, 0.7);
  font-size: var(--text-xs);
}

.logout-card {
  margin-top: 16rpx;
}

.version-note {
  display: block;
  margin: 40rpx 0 12rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  text-align: center;
}

.appearance-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx 24rpx;
  border-bottom: 1rpx solid var(--line);
}

.segmented {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
}

.segmented-item {
  padding: 10rpx 18rpx;
  border-radius: 16rpx;
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.3;
}

.segmented-item.is-active {
  background: var(--surface);
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-1);
}
</style>
