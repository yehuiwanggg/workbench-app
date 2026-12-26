<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppLockOverlay from '@/components/AppLockOverlay.vue'
import { syncAppLockState } from '@/services/app-lock'
import {
  addWorkItemComment,
  archiveWorkItem,
  createWorkItem,
  deleteWorkItemComment,
  listWorkItems,
  listWorkItemComments,
  reviewWorkItem,
  submitWorkItem,
  updateWorkItem,
  type WorkItemComment,
  type WorkItem,
} from '@/api/work-items'
import { getTeamProject, type TeamProjectDetail } from '@/api/projects'
import { fetchTeam, type TeamMember } from '@/api/team'
import { useAppearance } from '@/services/appearance'
import { errorText } from '@/services/workbench-connection'
import { useSession } from '@/stores/session'
import { messageTime } from '@/utils/format'
import {
  buildWorkItemEditPayload,
  canDeleteWorkItemComment,
  canReviewWorkItem,
  canSubmitWorkItem,
  canToggleWorkItemStatus,
  filterWorkItems,
  workItemStatusLabel,
  type WorkItemFilter,
} from '@/utils/work-item'

const { themeClass, fontClass } = useAppearance()
const session = useSession()

const projectId = ref('')
const projectName = ref('项目')
const detail = ref<TeamProjectDetail | null>(null)
const members = ref<TeamMember[]>([])
const items = ref<WorkItem[]>([])
const loading = ref(true)
const error = ref('')
const busy = ref(false)

const title = ref('')
const description = ref('')
const assigneeIndex = ref(0)
const myUserId = computed(() => session.account?.id ?? '')
const openCommentsId = ref('')
const comments = ref<WorkItemComment[]>([])
const commentsLoading = ref(false)
const commentDraft = ref('')
const commentsBusy = ref(false)
const editingId = ref('')
const editTitle = ref('')
const editDescription = ref('')
const editAssigneeIndex = ref(0)
const statusFilter = ref<WorkItemFilter>('all')
const filterOptions: Array<{ value: WorkItemFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'todo', label: '待办' },
  { value: 'doing', label: '进行中' },
  { value: 'review', label: '待评审' },
  { value: 'done', label: '已完成' },
]
const filteredItems = computed(() => filterWorkItems(items.value, statusFilter.value))

const canEdit = computed(() => detail.value?.access.canEdit === true)
const canManage = computed(() => detail.value?.access.canManage === true)
const assigneeOptions = computed(() => [
  { userId: null as string | null, label: '不分配' },
  ...members.value.map((member) => ({
    userId: member.userId,
    label: `${member.displayName || member.username}（@${member.username}）`,
  })),
])
const assigneeLabels = computed(() => assigneeOptions.value.map((item) => item.label))

function toast(value: string): void {
  uni.showToast({ title: value, icon: 'none' })
}

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  projectId.value = raw?.projectId ? decodeURIComponent(String(raw.projectId)) : ''
  projectName.value = raw?.name ? decodeURIComponent(String(raw.name)) : '项目'
  void load()
})

onShow(() => {
  syncAppLockState()
})

async function load(): Promise<void> {
  if (projectId.value === '') {
    loading.value = false
    error.value = '缺少项目'
    return
  }
  loading.value = true
  error.value = ''
  try {
    const [projectDetail, list] = await Promise.all([
      getTeamProject(projectId.value),
      listWorkItems(projectId.value),
    ])
    detail.value = projectDetail
    items.value = list
    try {
      members.value = (await fetchTeam(projectDetail.project.ownerOrgId)).members
    } catch {
      members.value = []
    }
  } catch (cause) {
    error.value = errorText(cause, '加载工作项失败')
  } finally {
    loading.value = false
  }
}

function onAssigneeChange(event: Event): void {
  const value = Number((event as unknown as { detail?: { value?: string | number } }).detail?.value)
  if (Number.isInteger(value) && value >= 0 && value < assigneeOptions.value.length) assigneeIndex.value = value
}

function onEditAssigneeChange(event: Event): void {
  const value = Number((event as unknown as { detail?: { value?: string | number } }).detail?.value)
  if (Number.isInteger(value) && value >= 0 && value < assigneeOptions.value.length) editAssigneeIndex.value = value
}

function startEdit(item: WorkItem): void {
  editingId.value = item.id
  editTitle.value = item.title
  editDescription.value = item.description
  const index = assigneeOptions.value.findIndex((option) => option.userId === item.assigneeUserId)
  editAssigneeIndex.value = index >= 0 ? index : 0
  openCommentsId.value = ''
}

function cancelEdit(): void {
  editingId.value = ''
}

async function saveEdit(item: WorkItem): Promise<void> {
  const value = editTitle.value.trim()
  if (value === '') {
    toast('任务标题不能为空')
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    // 分享用户可能拿不到组织成员列表：这时不提交负责人字段，避免把已有负责人清空。
    const payload = buildWorkItemEditPayload({
      title: value,
      description: editDescription.value,
      assigneeUserId: assigneeOptions.value[editAssigneeIndex.value]?.userId ?? null,
      canAssign: assigneeOptions.value.length > 1,
    })
    await updateWorkItem(item.id, payload)
    editingId.value = ''
    toast('已保存')
    await load()
  } catch (cause) {
    toast(errorText(cause, '保存失败'))
  } finally {
    busy.value = false
  }
}

async function create(): Promise<void> {
  const value = title.value.trim()
  if (value === '') {
    toast('先填写任务标题')
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    const assignee = assigneeOptions.value[assigneeIndex.value]?.userId ?? null
    await createWorkItem(projectId.value, {
      title: value,
      ...(description.value.trim() !== '' ? { description: description.value.trim() } : {}),
      assigneeUserId: assignee,
    })
    title.value = ''
    description.value = ''
    assigneeIndex.value = 0
    toast('已创建')
    await load()
  } catch (cause) {
    toast(errorText(cause, '创建失败'))
  } finally {
    busy.value = false
  }
}

async function changeStatus(item: WorkItem, status: 'todo' | 'doing'): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    await updateWorkItem(item.id, { status })
    await load()
  } catch (cause) {
    toast(errorText(cause, '修改状态失败'))
  } finally {
    busy.value = false
  }
}

async function submit(item: WorkItem): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    await submitWorkItem(item.id)
    toast('已提交评审')
    await load()
  } catch (cause) {
    toast(errorText(cause, '提交失败'))
  } finally {
    busy.value = false
  }
}

function review(item: WorkItem, decision: 'accept' | 'reject'): void {
  if (busy.value) return
  if (decision === 'accept') {
    uni.showModal({
      title: '通过评审',
      content: `通过「${item.title}」？`,
      confirmText: '通过',
      success: async (result) => {
        if (!result.confirm) return
        busy.value = true
        try {
          await reviewWorkItem(item.id, 'accept')
          toast('已通过')
          await load()
        } catch (cause) {
          toast(errorText(cause, '评审失败'))
        } finally {
          busy.value = false
        }
      },
    })
    return
  }
  uni.showModal({
    title: '退回修改',
    editable: true,
    placeholderText: '填写需要修改的地方',
    confirmText: '退回',
    success: async (result) => {
      if (!result.confirm) return
      const note = (result.content || '').trim()
      if (note === '') {
        toast('请填写修改意见')
        return
      }
      busy.value = true
      try {
        await reviewWorkItem(item.id, 'reject', note)
        toast('已退回')
        await load()
      } catch (cause) {
        toast(errorText(cause, '退回失败'))
      } finally {
        busy.value = false
      }
    },
  })
}

function archive(item: WorkItem): void {
  if (busy.value) return
  uni.showModal({
    title: '归档工作项',
    content: `归档「${item.title}」？`,
    confirmText: '归档',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      busy.value = true
      try {
        await archiveWorkItem(item.id)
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

async function toggleComments(item: WorkItem): Promise<void> {
  if (openCommentsId.value === item.id) {
    openCommentsId.value = ''
    comments.value = []
    return
  }
  openCommentsId.value = item.id
  comments.value = []
  commentDraft.value = ''
  commentsLoading.value = true
  try {
    comments.value = await listWorkItemComments(item.id)
  } catch (cause) {
    toast(errorText(cause, '加载评论失败'))
  } finally {
    commentsLoading.value = false
  }
}

async function sendComment(item: WorkItem): Promise<void> {
  const body = commentDraft.value.trim()
  if (body === '' || commentsBusy.value) return
  commentsBusy.value = true
  try {
    await addWorkItemComment(item.id, body)
    commentDraft.value = ''
    comments.value = await listWorkItemComments(item.id)
  } catch (cause) {
    toast(errorText(cause, '评论失败'))
  } finally {
    commentsBusy.value = false
  }
}

function removeComment(item: WorkItem, comment: WorkItemComment): void {
  if (commentsBusy.value) return
  uni.showModal({
    title: '删除评论',
    content: '删除这条评论？',
    confirmText: '删除',
    confirmColor: '#d93025',
    success: async (result) => {
      if (!result.confirm) return
      commentsBusy.value = true
      try {
        await deleteWorkItemComment(item.id, comment.id)
        comments.value = comments.value.filter((entry) => entry.id !== comment.id)
      } catch (cause) {
        toast(errorText(cause, '删除评论失败'))
      } finally {
        commentsBusy.value = false
      }
    },
  })
}

function commentTime(iso: string): string {
  const stamp = Date.parse(iso)
  return Number.isFinite(stamp) ? messageTime(stamp) : ''
}
</script>

<template>
  <view class="wi-page" :class="[themeClass, fontClass]">
    <view class="wi-head">
      <view class="wi-head-copy">
        <text class="wi-eyebrow">团队协作</text>
        <text class="wi-title">{{ projectName }}</text>
        <text class="wi-sub">工作项 {{ items.length }} 个 · {{ detail?.project.ownerOrgName || '个人空间' }}</text>
      </view>
      <view class="pw-icon-btn is-surface" role="button" aria-label="刷新工作项" @tap="load">
        <AppIcon name="refresh" :size="19" :stroke-width="2" tone="ink2" />
      </view>
    </view>

    <view v-if="canEdit" class="wi-card">
      <text class="wi-card-title">新建工作项</text>
      <input v-model="title" class="wi-input" type="text" placeholder="任务标题" />
      <textarea
        v-model="description"
        class="wi-textarea"
        :maxlength="2000"
        placeholder="描述（可选）"
        :show-confirm-bar="false"
      />
      <view v-if="assigneeOptions.length > 1" class="wi-row">
        <text class="wi-label">负责人</text>
        <picker mode="selector" :range="assigneeLabels" :value="assigneeIndex" @change="onAssigneeChange">
          <view class="wi-picker">{{ assigneeLabels[assigneeIndex] }}</view>
        </picker>
      </view>
      <view class="pw-btn is-primary wi-save" :class="{ 'is-disabled': busy }" role="button" @tap="create">
        {{ busy ? '处理中…' : '创建' }}
      </view>
    </view>

    <view v-if="loading" class="wi-empty">正在读取工作项…</view>
    <view v-else-if="error" class="wi-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost wi-retry" role="button" @tap="load">重试</view>
    </view>
    <view v-else-if="items.length === 0" class="wi-empty">还没有工作项</view>
    <view v-else class="wi-list">
      <view class="wi-filters">
        <view
          v-for="option in filterOptions"
          :key="option.value"
          class="wi-filter"
          :class="{ 'is-active': statusFilter === option.value }"
          role="button"
          @tap="statusFilter = option.value"
        >
          {{ option.label }}
        </view>
      </view>
      <view v-if="filteredItems.length === 0" class="wi-empty">没有符合条件的任务</view>
      <view v-for="item in filteredItems" :key="item.id" class="wi-item">
        <view class="wi-item-head">
          <text class="wi-item-title">{{ item.title }}</text>
          <text class="wi-status" :class="`is-${item.status}`">{{ workItemStatusLabel(item.status) }}</text>
        </view>
        <text v-if="item.description" class="wi-item-desc">{{ item.description }}</text>
        <text class="wi-item-meta">
          {{ item.assigneeUserId ? `负责人：${item.assigneeDisplayName || item.assigneeUsername}` : '未分配' }}
          <template v-if="item.reviewNote"> · 评审意见：{{ item.reviewNote }}</template>
        </text>
        <view v-if="editingId === item.id" class="wi-edit-form">
          <input v-model="editTitle" class="wi-input" type="text" placeholder="任务标题" />
          <textarea
            v-model="editDescription"
            class="wi-textarea"
            :maxlength="2000"
            placeholder="描述（可选）"
            :show-confirm-bar="false"
          />
          <view v-if="assigneeOptions.length > 1" class="wi-row">
            <text class="wi-label">负责人</text>
            <picker mode="selector" :range="assigneeLabels" :value="editAssigneeIndex" @change="onEditAssigneeChange">
              <view class="wi-picker">{{ assigneeLabels[editAssigneeIndex] }}</view>
            </picker>
          </view>
          <view class="wi-actions">
            <view class="wi-action is-primary" role="button" @tap="saveEdit(item)">保存</view>
            <view class="wi-action" role="button" @tap="cancelEdit">取消</view>
          </view>
        </view>
        <view v-if="editingId !== item.id" class="wi-actions">
          <template v-if="canEdit">
            <view class="wi-action" role="button" @tap="startEdit(item)">编辑</view>
            <view
              v-if="canToggleWorkItemStatus(item.status)"
              class="wi-action"
              role="button"
              @tap="changeStatus(item, item.status === 'doing' ? 'todo' : 'doing')"
            >
              {{ item.status === 'doing' ? '放回待办' : '开始' }}
            </view>
            <view
              v-if="canSubmitWorkItem(item.status)"
              class="wi-action is-primary"
              role="button"
              @tap="submit(item)"
            >
              提交评审
            </view>
          </template>
          <template v-if="canManage && canReviewWorkItem(item.status)">
            <view class="wi-action is-primary" role="button" @tap="review(item, 'accept')">通过</view>
            <view class="wi-action is-danger" role="button" @tap="review(item, 'reject')">退回修改</view>
          </template>
          <view v-if="canManage" class="wi-action is-danger" role="button" @tap="archive(item)">归档</view>
          <view class="wi-action" role="button" @tap="toggleComments(item)">
            {{ openCommentsId === item.id ? '收起评论' : '评论' }}
          </view>
        </view>
        <view v-if="openCommentsId === item.id" class="wi-comments">
          <view v-if="commentsLoading" class="wi-comment-empty">正在读取评论…</view>
          <view v-else-if="comments.length === 0" class="wi-comment-empty">还没有评论</view>
          <view v-for="comment in comments" :key="comment.id" class="wi-comment">
            <view class="wi-comment-head">
              <text class="wi-comment-author">{{ comment.authorDisplayName || comment.authorUsername }}</text>
              <text class="wi-comment-time">{{ commentTime(comment.createdAt) }}</text>
              <view
                v-if="canDeleteWorkItemComment(myUserId, comment.authorId, canManage)"
                class="wi-comment-delete"
                role="button"
                @tap="removeComment(item, comment)"
              >
                删除
              </view>
            </view>
            <text class="wi-comment-body">{{ comment.body }}</text>
          </view>
          <view v-if="canEdit" class="wi-comment-form">
            <input
              v-model="commentDraft"
              class="wi-input wi-comment-input"
              type="text"
              placeholder="写评论…"
              confirm-type="send"
              @confirm="sendComment(item)"
            />
            <view
              class="wi-action is-primary"
              :class="{ 'is-disabled': commentsBusy }"
              role="button"
              @tap="sendComment(item)"
            >
              发送
            </view>
          </view>
        </view>
      </view>
    </view>
    <AppLockOverlay />
  </view>
</template>

<style scoped lang="scss">
.wi-page {
  min-height: 100vh;
  padding: 28rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}

.wi-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.wi-head-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.wi-eyebrow {
  color: var(--muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
}

.wi-title {
  color: var(--ink);
  font-size: var(--text-xl);
  font-weight: 700;
}

.wi-sub {
  color: var(--muted);
  font-size: var(--text-xs);
}

.wi-card {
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

.wi-card-title {
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
}

.wi-input {
  width: 100%;
  height: 80rpx;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-sm);
}

.wi-textarea {
  width: 100%;
  min-height: 130rpx;
  padding: 16rpx 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 20rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.wi-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.wi-label {
  flex: none;
  color: var(--muted);
  font-size: var(--text-xs);
}

.wi-picker {
  min-height: 64rpx;
  display: flex;
  align-items: center;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 18rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-sm);
}

.wi-save {
  min-height: 80rpx;
  font-size: var(--text-base);
}

.wi-save.is-disabled {
  opacity: 0.5;
}

.wi-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.wi-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.wi-filter {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 999rpx;
  background: var(--surface);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.wi-filter.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.wi-item {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 24rpx;
  border: 1rpx solid var(--line);
  border-radius: 28rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.wi-item-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.wi-item-title {
  flex: 1;
  min-width: 0;
  color: var(--ink);
  font-size: var(--text-base);
  font-weight: 650;
  overflow-wrap: anywhere;
}

.wi-status {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
}

.wi-status.is-doing {
  background: var(--primary-soft);
  color: var(--primary);
}

.wi-status.is-review {
  background: var(--warm-soft);
  color: var(--warm-ink);
}

.wi-status.is-done {
  background: var(--success-soft);
  color: var(--success);
}

.wi-item-desc {
  color: var(--ink-2);
  font-size: var(--text-sm);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.wi-item-meta {
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.wi-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 6rpx;
}

.wi-edit-form {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 6rpx;
  padding: 16rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
}

.wi-action {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 16rpx;
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 600;
}

.wi-action.is-primary {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.wi-action.is-danger {
  border-color: rgba(220, 38, 38, 0.25);
  background: var(--red-soft);
  color: var(--red);
}

.wi-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 60rpx 20rpx;
  color: var(--muted);
  font-size: var(--text-sm);
}

.wi-comments {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 8rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid var(--line);
}

.wi-comment-empty {
  color: var(--muted);
  font-size: var(--text-xs);
}

.wi-comment {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 14rpx 16rpx;
  border-radius: 16rpx;
  background: var(--surface-2);
}

.wi-comment-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.wi-comment-author {
  color: var(--ink);
  font-size: var(--text-xs);
  font-weight: 600;
}

.wi-comment-time {
  flex: 1;
  color: var(--faint);
  font-size: var(--text-xs);
}

.wi-comment-delete {
  flex: none;
  padding: 4rpx 12rpx;
  color: var(--red);
  font-size: var(--text-xs);
}

.wi-comment-body {
  color: var(--ink-2);
  font-size: var(--text-sm);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.wi-comment-form {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.wi-comment-input {
  flex: 1;
  min-width: 0;
}

.wi-action.is-disabled {
  opacity: 0.5;
}

.wi-retry {
  min-height: 64rpx;
  padding: 0 28rpx;
  font-size: var(--text-xs);
}
</style>
