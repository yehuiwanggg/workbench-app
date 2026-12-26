<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import {
  archiveTeamProject,
  createTeamProject,
  getTeamProject,
  listTeamProjects,
  removeTeamProjectShare,
  shareTeamProject,
  updateTeamProject,
  type TeamProject,
  type TeamProjectDetail,
} from '@/api/projects'
import { useAppearance } from '@/services/appearance'
import { errorText } from '@/services/workbench-connection'
import { buildProjectEditPayload, projectRoleLabel } from '@/utils/team-project'

const { themeClass, fontClass } = useAppearance()

const projects = ref<TeamProject[]>([])
const loading = ref(true)
const error = ref('')
const busy = ref(false)
const name = ref('')
const gitUrl = ref('')
const defaultBranch = ref('')

const selectedId = ref('')
const detail = ref<TeamProjectDetail | null>(null)
const detailLoading = ref(false)
const shareUsername = ref('')
const shareRole = ref<'viewer' | 'editor'>('viewer')
const editingId = ref('')
const editName = ref('')
const editGitUrl = ref('')
const editBranch = ref('')

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

onLoad(() => {
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    projects.value = await listTeamProjects()
  } catch (cause) {
    error.value = errorText(cause, '加载团队项目失败')
  } finally {
    loading.value = false
  }
}

async function create(): Promise<void> {
  const value = name.value.trim()
  if (value === '') {
    toast('先填写项目名称')
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    await createTeamProject({
      name: value,
      ...(gitUrl.value.trim() !== '' ? { gitUrl: gitUrl.value.trim() } : {}),
      ...(defaultBranch.value.trim() !== '' ? { defaultBranch: defaultBranch.value.trim() } : {}),
    })
    name.value = ''
    gitUrl.value = ''
    defaultBranch.value = ''
    toast('已创建项目')
    await load()
  } catch (cause) {
    toast(errorText(cause, '创建失败'))
  } finally {
    busy.value = false
  }
}

async function openDetail(project: TeamProject): Promise<void> {
  if (selectedId.value === project.id) {
    selectedId.value = ''
    detail.value = null
    return
  }
  selectedId.value = project.id
  detail.value = null
  detailLoading.value = true
  try {
    detail.value = await getTeamProject(project.id)
  } catch (cause) {
    toast(errorText(cause, '加载项目详情失败'))
    selectedId.value = ''
  } finally {
    detailLoading.value = false
  }
}

function openWorkItems(project: TeamProject): void {
  uni.navigateTo({
    url: `/pages/work-items/index?projectId=${encodeURIComponent(project.id)}&name=${encodeURIComponent(project.name)}`,
  })
}

function startEditProject(project: TeamProject): void {
  editingId.value = project.id
  editName.value = project.name
  editGitUrl.value = project.gitUrl ?? ''
  editBranch.value = project.defaultBranch ?? ''
}

function cancelEditProject(): void {
  editingId.value = ''
}

async function saveProjectEdit(project: TeamProject): Promise<void> {
  if (busy.value) return
  const payload = buildProjectEditPayload({
    name: editName.value,
    gitUrl: editGitUrl.value,
    defaultBranch: editBranch.value,
  })
  if (!payload.name) {
    toast('项目名称不能为空')
    return
  }
  busy.value = true
  try {
    await updateTeamProject(project.id, payload)
    editingId.value = ''
    toast('已保存')
    await load()
    await reloadDetail()
  } catch (cause) {
    toast(errorText(cause, '保存失败'))
  } finally {
    busy.value = false
  }
}

async function reloadDetail(): Promise<void> {
  if (selectedId.value === '') return
  detailLoading.value = true
  try {
    detail.value = await getTeamProject(selectedId.value)
  } catch (cause) {
    toast(errorText(cause, '刷新项目失败'))
  } finally {
    detailLoading.value = false
  }
}

async function share(): Promise<void> {
  const username = shareUsername.value.trim()
  if (username === '') {
    toast('输入要分享给的账号用户名')
    return
  }
  if (selectedId.value === '' || busy.value) return
  busy.value = true
  try {
    await shareTeamProject(selectedId.value, username, shareRole.value)
    shareUsername.value = ''
    toast('已分享')
    await reloadDetail()
  } catch (cause) {
    toast(errorText(cause, '分享失败'))
  } finally {
    busy.value = false
  }
}

function confirmRemoveShare(shareId: string, label: string): void {
  if (selectedId.value === '' || busy.value) return
  uni.showModal({
    title: '取消分享',
    content: `取消「${label}」对这个项目的访问权限？`,
    confirmText: '取消分享',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busy.value = true
      try {
        await removeTeamProjectShare(selectedId.value, shareId)
        toast('已取消分享')
        await reloadDetail()
      } catch (cause) {
        toast(errorText(cause, '取消分享失败'))
      } finally {
        busy.value = false
      }
    },
  })
}

function confirmArchive(project: TeamProject): void {
  if (busy.value) return
  uni.showModal({
    title: '归档项目',
    content: `归档「${project.name}」？归档后不会出现在项目列表里。`,
    confirmText: '归档',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busy.value = true
      try {
        await archiveTeamProject(project.id)
        selectedId.value = ''
        detail.value = null
        toast('已归档')
        await load()
      } catch (cause) {
        toast(errorText(cause, '归档失败'))
      } finally {
        busy.value = false
      }
    },
  })
}
</script>

<template>
  <view class="projects-page" :class="[themeClass, fontClass]">
    <view class="projects-head">
      <view class="projects-head-copy">
        <text class="projects-eyebrow">团队协作</text>
        <text class="projects-title">团队项目</text>
        <text class="projects-sub">{{ projects.length }} 个项目 · 组织内可见，可分享给其他账号</text>
      </view>
      <view class="pw-icon-btn is-surface" role="button" aria-label="刷新项目" @tap="load">
        <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view class="projects-card">
      <text class="projects-card-title">新建项目</text>
      <input v-model="name" class="projects-input" type="text" placeholder="项目名称" />
      <input v-model="gitUrl" class="projects-input" type="text" placeholder="Git 地址（可选）" />
      <input v-model="defaultBranch" class="projects-input" type="text" placeholder="默认分支（可选，默认 main）" />
      <view class="pw-btn is-primary projects-save" :class="{ 'is-disabled': busy }" role="button" @tap="create">
        {{ busy ? '处理中…' : '创建项目' }}
      </view>
    </view>

    <view v-if="loading" class="projects-empty">正在读取项目…</view>
    <view v-else-if="error" class="projects-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost projects-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="projects.length === 0" class="projects-empty">还没有团队项目</view>
    <view v-else class="projects-list">
      <view v-for="project in projects" :key="project.id" class="projects-item">
        <view class="projects-item-head" role="button" @tap="openDetail(project)">
          <view class="projects-item-copy">
            <text class="projects-item-name">{{ project.name }}</text>
            <text class="projects-item-sub">
              {{ project.ownerOrgName || '个人空间' }} · {{ project.defaultBranch || 'main' }}
              {{ project.gitUrl ? ` · ${project.gitUrl}` : '' }}
            </text>
          </view>
          <text class="projects-role" :class="`is-${project.role}`">{{ projectRoleLabel(project.role) }}</text>
          <AppIcon
            :name="selectedId === project.id ? 'chevron-up' : 'chevron-down'"
            :size="14"
            tone="faint"
          />
        </view>

        <view v-if="selectedId === project.id" class="projects-detail">
          <view v-if="detailLoading" class="projects-detail-state">正在读取详情…</view>
          <template v-else-if="detail">
            <view class="projects-detail-row">
              <text class="projects-label">我的权限</text>
              <text class="projects-value">
                {{ projectRoleLabel(detail.access.role) }}（{{ detail.access.source === 'org' ? '组织成员' : '分享' }}）
              </text>
            </view>
            <view v-if="detail.access.canEdit" class="projects-detail-row">
              <text class="projects-label">项目信息</text>
              <view class="projects-action" role="button" @tap="startEditProject(project)">编辑项目</view>
            </view>
            <view v-if="editingId === project.id" class="projects-edit-form">
              <input v-model="editName" class="projects-input" type="text" placeholder="项目名称" />
              <input v-model="editGitUrl" class="projects-input" type="text" placeholder="Git 地址（留空清除）" />
              <input v-model="editBranch" class="projects-input" type="text" placeholder="默认分支（留空保持）" />
              <view class="projects-edit-actions">
                <view class="pw-btn is-primary projects-share-btn" :class="{ 'is-disabled': busy }" role="button" @tap="saveProjectEdit(project)">
                  保存
                </view>
                <view class="pw-btn is-ghost projects-share-btn" role="button" @tap="cancelEditProject">取消</view>
              </view>
            </view>
            <view class="projects-detail-row">
              <text class="projects-label">工作项</text>
              <view class="projects-action" role="button" @tap="openWorkItems(project)">查看 / 分配</view>
            </view>
            <template v-if="detail.access.canShare">
              <view class="projects-share-box">
                <text class="projects-label">分享给其他账号</text>
                <view class="projects-share-row">
                  <input
                    v-model="shareUsername"
                    class="projects-input projects-share-input"
                    type="text"
                    placeholder="账号用户名"
                  />
                  <view class="projects-role-chips">
                    <view
                      class="projects-role-chip"
                      :class="{ 'is-active': shareRole === 'viewer' }"
                      role="button"
                      @tap="shareRole = 'viewer'"
                    >
                      只读
                    </view>
                    <view
                      class="projects-role-chip"
                      :class="{ 'is-active': shareRole === 'editor' }"
                      role="button"
                      @tap="shareRole = 'editor'"
                    >
                      可编辑
                    </view>
                  </view>
                </view>
                <view class="pw-btn is-ghost projects-share-btn" :class="{ 'is-disabled': busy }" role="button" @tap="share">
                  分享
                </view>
              </view>
              <view v-if="detail.shares.length > 0" class="projects-shares">
                <text class="projects-label">已分享给</text>
                <view v-for="share in detail.shares" :key="share.id" class="projects-share-item">
                  <view class="projects-share-copy">
                    <text class="projects-share-name">{{ share.displayName || share.username }}</text>
                    <text class="projects-share-meta">@{{ share.username }} · {{ projectRoleLabel(share.role) }}</text>
                  </view>
                  <view class="projects-action is-danger" role="button" @tap="confirmRemoveShare(share.id, share.displayName || share.username)">
                    取消分享
                  </view>
                </view>
              </view>
            </template>
            <view v-if="detail.access.canManage" class="projects-manage">
              <view class="projects-action is-danger" role="button" @tap="confirmArchive(project)">归档项目</view>
            </view>
          </template>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.projects-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.projects-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.projects-head-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.projects-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.projects-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.projects-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.projects-card {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-bottom: 24rpx;
  padding: 26rpx;
  border: 1rpx solid var(--line);
  border-radius: 30rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.projects-card-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.projects-input {
  width: 100%;
  height: 80rpx;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-sm);
}

.projects-save {
  min-height: 80rpx;
  font-size: var(--text-base);
}

.projects-save.is-disabled,
.projects-share-btn.is-disabled {
  opacity: 0.5;
}

.projects-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.projects-item {
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
  overflow: hidden;
}

.projects-item-head {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 24rpx;
}

.projects-item-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.projects-item-name {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.projects-item-sub {
  color: var(--muted);
  font-size: var(--text-xs);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.projects-role {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
}

.projects-role.is-owner,
.projects-role.is-admin {
  background: var(--primary-soft);
  color: var(--primary);
}

.projects-role.is-editor {
  background: var(--warm-soft);
  color: var(--warm-ink);
}

.projects-detail {
  padding: 0 24rpx 24rpx;
  border-top: 1rpx solid var(--line);
}

.projects-detail-state {
  padding: 24rpx 0 4rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.projects-detail-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18rpx 0 4rpx;
}

.projects-label {
  color: var(--muted);
  font-size: var(--text-xs);
}

.projects-value {
  color: var(--ink-2);
  font-size: var(--text-sm);
}

.projects-share-box {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--line);
}

.projects-share-row {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.projects-share-input {
  width: 100%;
}

.projects-role-chips {
  display: flex;
  gap: 12rpx;
}

.projects-role-chip {
  min-height: 58rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 24rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.projects-role-chip.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.projects-share-btn {
  min-height: 68rpx;
  font-size: var(--text-sm);
}

.projects-edit-form {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 12rpx;
  padding: 16rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
}

.projects-edit-actions {
  display: flex;
  gap: 12rpx;
}

.projects-edit-actions .projects-share-btn {
  flex: 1;
}

.projects-shares {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--line);
}

.projects-share-item {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.projects-share-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.projects-share-name {
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 600;
}

.projects-share-meta {
  color: var(--muted);
  font-size: var(--text-xs);
}

.projects-action {
  flex: none;
  min-height: 52rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 20rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 14rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.projects-action.is-danger {
  border-color: rgba(220, 38, 38, 0.25);
  background: var(--red-soft);
  color: var(--red);
}

.projects-manage {
  display: flex;
  justify-content: flex-end;
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--line);
}

.projects-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 60rpx 20rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.projects-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
