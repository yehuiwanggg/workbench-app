<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { getGatewayHealth, listGatewaySessions, type GatewaySession } from '@/api/gateway'
import { currentBinding, listBindings, setCurrentBinding, type WorkbenchBinding } from '@/services/bindings'
import { resetConnectionCache } from '@/services/connection-status'
import WorkbenchSwitcher from '@/components/WorkbenchSwitcher.vue'
import { groupSessionsByProject, type SessionProject } from '@/services/session-projects'
import { describeConnectionError } from '@/services/workbench-connection'
import { workbenchLabel } from '@/services/workbench-alias'
import type { TabKey } from '@/types/navigation'

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{ navigate: [tab: TabKey, project?: string] }>()

const sessions = ref<GatewaySession[]>([])
const workbenchName = ref('本机工作台')
const connected = ref(false)
const loading = ref(true)
const refreshing = ref(false)
const loadedOnce = ref(false)
const error = ref('')
// 顶部工作台切换：列出所有绑定，选中后按新绑定重新加载。
const bindings = ref<WorkbenchBinding[]>([])
const currentId = ref(currentBinding()?.id ?? '')

const projects = computed<SessionProject[]>(() => groupSessionsByProject(sessions.value))

/** 切工作台：写当前绑定后清空重拉，旧请求由 loadToken 丢弃。 */
function switchWorkbench(id: string): void {
  if (id === currentId.value) return
  setCurrentBinding(id)
  resetConnectionCache()
  inFlight = false
  loadedOnce.value = false
  sessions.value = []
  currentId.value = id
  void load()
}

// 切 Tab 会触发静默刷新；旧请求晚到时不能覆盖新结果。
let loadToken = 0
// onShow 与子组件 onMounted 在 H5 上可能各触发一次；同一时刻只放行一个请求。
let inFlight = false

onMounted(() => {
  if (props.active) void load()
})

watch(() => props.active, (active) => {
  if (active) void load()
})

async function load(): Promise<void> {
  if (inFlight) return
  inFlight = true
  const token = ++loadToken
  currentId.value = currentBinding()?.id ?? ''
  bindings.value = listBindings()
  // 网关没连上时也要显示备注：先用当前绑定算，别退回机器名/兜底文案。
  const current = currentBinding()
  workbenchName.value = current ? workbenchLabel(current.id, current.name) : '本机工作台'
  if (!loadedOnce.value) loading.value = true
  else refreshing.value = true
  error.value = ''
  try {
    const [health, list] = await Promise.all([getGatewayHealth(), listGatewaySessions()])
    if (token !== loadToken) return
    connected.value = health.bridge.available
    workbenchName.value = workbenchLabel(
      health.workbench.id,
      health.workbench.name,
      currentBinding()?.id ?? '',
    )
    sessions.value = list
    loadedOnce.value = true
  } catch (cause) {
    if (token !== loadToken) return
    connected.value = false
    error.value = describeConnectionError(cause)
  } finally {
    if (token === loadToken) {
      loading.value = false
      refreshing.value = false
    }
    inFlight = false
  }
}

function openProject(item: SessionProject): void {
  emit('navigate', 'sessions', item.id)
}

defineExpose({ refresh: load })
</script>

<template>
  <view class="pw-page with-tabbar">
    <view class="pw-page-head">
      <view>
        <text class="pw-eyebrow">{{ loading ? '工作区与仓库' : `共 ${projects.length} 个项目` }}</text>
        <text class="pw-page-title">项目</text>
      </view>
      <view class="head-actions">
        <view
          class="pw-icon-btn is-surface"
          :class="{ 'is-spinning': refreshing }"
          role="button"
          aria-label="刷新项目"
          @tap="load"
        >
          <AppIcon name="refresh" :size="21" :stroke-width="2" tone="ink2" />
        </view>
      </view>
    </view>

    <WorkbenchSwitcher
      :items="bindings"
      :current-id="currentId"
      :name="workbenchName"
      :connected="connected"
      :meta="connected ? `在线 · ${projects.length} 个项目` : '未连接'"
      @change="switchWorkbench"
      @manage="emit('navigate', 'workbenches')"
    />

    <view v-if="loading" class="project-list">
      <view v-for="n in 3" :key="n" class="project-skeleton">
        <view class="skeleton-icon pw-skeleton" />
        <view class="skeleton-copy">
          <view class="skeleton-title pw-skeleton" />
          <view class="skeleton-sub pw-skeleton" />
        </view>
      </view>
    </view>
    <view v-else-if="error" class="state-block">
      <view class="state-mark"><AppIcon name="alert" :size="26" tone="orange" /></view>
      <text class="state-title">项目暂时不可用</text>
      <text class="state-text">{{ error }}</text>
      <view class="pw-btn is-ghost state-btn" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="projects.length === 0" class="state-block">
      <view class="state-mark"><AppIcon name="folder" :size="26" tone="primary" /></view>
      <text class="state-title">还没有项目</text>
      <text class="state-text">项目由桌面端工作区管理，打开一个工作区后这里会自动出现。</text>
    </view>
    <view v-else class="project-list">
      <view v-for="item in projects" :key="item.id" class="pw-project-card" role="button" @tap="openProject(item)">
        <view class="pw-project-top">
          <view class="pw-project-icon"><AppIcon name="folder" :size="22" tone="primary" /></view>
          <view class="pw-project-copy">
            <text class="pw-project-name">{{ item.name }}</text>
            <text class="pw-project-git">{{ item.path }}</text>
          </view>
        </view>
        <view class="pw-project-meta">
          <text>{{ item.count }} 个会话</text>
          <AppIcon class="pw-chevron" name="chevron-right" :size="15" tone="faint" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.head-actions {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.pw-icon-btn.is-spinning :deep(.app-icon) {
  animation: spin 800ms linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.project-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.project-skeleton {
  display: flex;
  align-items: center;
  gap: 22rpx;
  padding: 30rpx;
  border: 1rpx solid var(--line);
  border-radius: 36rpx;
  background: var(--surface);
}

.skeleton-icon {
  width: 80rpx;
  height: 80rpx;
  border-radius: 24rpx;
  flex: none;
}

.skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.skeleton-title {
  width: 46%;
  height: 28rpx;
}

.skeleton-sub {
  width: 70%;
  height: 22rpx;
}

.state-block {
  margin-top: 96rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 0 32rpx;
  text-align: center;
}

.state-mark {
  width: 96rpx;
  height: 96rpx;
  border-radius: 28rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.state-title {
  font-size: var(--text-lg);
  font-weight: 650;
}

.state-text {
  max-width: 560rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.state-btn {
  width: 280rpx;
  margin-top: 16rpx;
}

.manage-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  margin: 36rpx 0 8rpx;
  color: var(--faint);
  font-size: var(--text-xs);
}

@media (prefers-reduced-motion: reduce) {
  .pw-icon-btn.is-spinning :deep(.app-icon) {
    animation: none;
  }
}
</style>
