<script setup lang="ts">
import { ref } from 'vue'
import { onHide, onLoad, onShow } from '@dcloudio/uni-app'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppTabbar from '@/components/AppTabbar.vue'
import AppUpdateProgress from '@/components/AppUpdateProgress.vue'
import GlobalAttentionLayer from '@/components/GlobalAttentionLayer.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import HomeView from '@/views/home/HomeView.vue'
import SessionsView from '@/views/sessions/SessionsView.vue'
import ProjectsView from '@/views/projects/ProjectsView.vue'
import WorkbenchesView from '@/views/workbenches/WorkbenchesView.vue'
import ProfileView from '@/views/profile/ProfileView.vue'
import { useSession } from '@/stores/session'
import { isTabKey, type TabKey } from '@/types/navigation'
import { useAppearance } from '@/services/appearance'
import { syncAppLockState } from '@/services/app-lock'
import { registerPushDevice } from '@/services/push'

const session = useSession()
const { themeClass, fontClass } = useAppearance()
const activeTab = ref<TabKey>('home')
const projectFilter = ref('')
// 首次 onShow 与子组件自己的 onMounted 会同时触发；只让子组件负责首屏加载，避免重复请求。
let shownOnce = false
// 只有页面真的被隐藏过（进会话详情、切到后台）才需要在回来时刷新；
// 首屏连续触发的 onShow 没有 onHide 配对，不能当成“回到页面”。
let hasHidden = false

const homeRef = ref<InstanceType<typeof HomeView> | null>(null)
const sessionsRef = ref<InstanceType<typeof SessionsView> | null>(null)
const projectsRef = ref<InstanceType<typeof ProjectsView> | null>(null)
const workbenchesRef = ref<InstanceType<typeof WorkbenchesView> | null>(null)
const profileRef = ref<InstanceType<typeof ProfileView> | null>(null)

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  const tab = String(raw?.tab ?? '')
  if (isTabKey(tab)) activeTab.value = tab
  if (raw?.project) projectFilter.value = decodeURIComponent(String(raw.project))
})

onShow(() => {
  syncAppLockState()
  if (!session.signedIn) {
    // 冷启动的未登录跳转由 App.vue 统一处理；这里只兜底运行中登录态失效，避免两个 reLaunch 叠加。
    if (shownOnce) uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (!shownOnce) {
    shownOnce = true
    void registerPushDevice()
    return
  }
  if (!hasHidden) return
  hasHidden = false
  // 从会话详情返回、或 App 从后台回前台时主动拉一次新数据，保留当前 tab。
  void refreshActive()
})

onHide(() => {
  hasHidden = true
})

async function refreshActive(): Promise<void> {
  if (activeTab.value === 'home') await homeRef.value?.refresh()
  if (activeTab.value === 'sessions') {
    await sessionsRef.value?.refresh()
    if (projectFilter.value) sessionsRef.value?.setProject(projectFilter.value)
  }
  if (activeTab.value === 'projects') await projectsRef.value?.refresh()
  if (activeTab.value === 'workbenches') await workbenchesRef.value?.refresh()
  if (activeTab.value === 'profile') profileRef.value?.refresh()
}

/**
 * 四个一级页常驻在一个 Shell 里，切换只改 active 标记：
 * - 不 reLaunch，页面组件和滚动位置都保留，不会整屏重建闪一下；
 * - 目标页激活后自己静默刷新，旧数据先显示，避免白屏。
 */
function switchTab(tab: TabKey): void {
  if (!isTabKey(tab) || tab === activeTab.value) return
  activeTab.value = tab
  projectFilter.value = ''
  // 底栏切走会话时清掉项目筛选，下次从底栏回来看到的是全部会话。
  // 目标页的 active watcher 会自己静默刷新，这里不再重复发请求。
  sessionsRef.value?.setProject('')
}

function onSessionsNavigate(tab: TabKey, project?: string): void {
  if (!isTabKey(tab)) return
  activeTab.value = tab
  if (tab === 'sessions') {
    projectFilter.value = project ?? ''
    void sessionsRef.value?.setProject(projectFilter.value)
  }
}

function onProjectsNavigate(tab: TabKey, project?: string): void {
  onSessionsNavigate(tab, project)
}

function onSimpleNavigate(tab: TabKey): void {
  switchTab(tab)
}

function openSession(id: string): void {
  if (!id) {
    // 新建会话先走草稿页，第一条消息发出时才落库。
    uni.navigateTo({ url: '/pages/session/index?draft=1' })
    return
  }
  uni.navigateTo({ url: `/pages/session/index?id=${encodeURIComponent(id)}` })
}

function openDevice(): void {
  switchTab('workbenches')
}
</script>

<template>
  <view class="pw-screen app-shell" :class="[themeClass, fontClass]">
    <AppStatusBar />
    <view class="shell-body">
      <HomeView
        v-show="activeTab === 'home'"
        ref="homeRef"
        :active="activeTab === 'home'"
        @navigate="onSimpleNavigate"
        @open-session="openSession"
      />
      <SessionsView
        v-show="activeTab === 'sessions'"
        ref="sessionsRef"
        :active="activeTab === 'sessions'"
        @navigate="onSessionsNavigate"
        @open-session="openSession"
        @open-device="openDevice"
      />
      <ProjectsView
        v-show="activeTab === 'projects'"
        ref="projectsRef"
        :active="activeTab === 'projects'"
        @navigate="onProjectsNavigate"
      />
      <WorkbenchesView
        v-show="activeTab === 'workbenches'"
        ref="workbenchesRef"
        :active="activeTab === 'workbenches'"
        @navigate="onSimpleNavigate"
      />
      <ProfileView
        v-show="activeTab === 'profile'"
        ref="profileRef"
        :active="activeTab === 'profile'"
        @navigate="onSimpleNavigate"
      />
    </view>
    <AppTabbar :active="activeTab" @change="switchTab" />
    <AppUpdateProgress />
    <GlobalAttentionLayer />
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.app-shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.shell-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* 四个视图叠在同一块区域里，v-show 只切可见性，切回时不重建、不闪白。 */
.shell-body > :deep(view) {
  flex: 1;
  min-height: 0;
}
</style>
