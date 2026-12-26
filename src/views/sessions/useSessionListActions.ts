import { computed, ref, type Ref } from 'vue'
import { archiveGatewaySession, renameGatewaySession, type GatewaySession } from '@/api/gateway'
import { errorText } from '@/services/workbench-connection'
import {
  loadSessionPrefs,
  markSessionRead,
  saveSessionPrefs,
  toggleId,
  withReadBaseline,
  type SessionPrefs,
} from '@/services/session-preferences'

interface SessionListActionsOptions {
  sessions: Ref<GatewaySession[]>
  toast: (title: string) => void
}

/**
 * 会话列表的本机偏好与操作：置顶、收藏、已读、重命名、归档和多选批量归档。
 * 偏好按当前工作台绑定分开存；归档走网关的会话删除（DSH 工作区归档）。
 */
export function useSessionListActions(options: SessionListActionsOptions) {
  const prefs = ref<SessionPrefs>({ pinned: [], favorites: [], lastRead: {} })
  const scope = ref('')
  const deletingId = ref('')
  const selectionMode = ref(false)
  const selectedIds = ref<string[]>([])
  const actionSheetSession = ref<GatewaySession | null>(null)
  const actionSheetItems = ref<Array<{ id: string; label: string; danger?: boolean }>>([])

  const pinned = computed(() => prefs.value.pinned)
  const favorites = computed(() => prefs.value.favorites)
  const lastRead = computed(() => prefs.value.lastRead)

  function persist(): void {
    saveSessionPrefs(scope.value, prefs.value)
  }

  /** 切换工作台或重新加载列表时调用：读取该绑定的偏好，并给没见过的会话补已读基线。 */
  function loadPrefs(nextScope: string): void {
    scope.value = nextScope
    prefs.value = withReadBaseline(loadSessionPrefs(nextScope), options.sessions.value)
    persist()
    exitSelection()
  }

  /** 列表刷新后调用：新出现的会话以当前最后回复时间为已读基线。 */
  function syncBaseline(): void {
    const next = withReadBaseline(prefs.value, options.sessions.value)
    if (next !== prefs.value) {
      prefs.value = next
      persist()
    }
  }

  function markRead(session: GatewaySession): void {
    const next = markSessionRead(prefs.value, session)
    if (next !== prefs.value) {
      prefs.value = next
      persist()
    }
  }

  function togglePin(id: string): void {
    const wasPinned = prefs.value.pinned.includes(id)
    prefs.value = { ...prefs.value, pinned: toggleId(prefs.value.pinned, id) }
    persist()
    options.toast(wasPinned ? '已取消置顶' : '已置顶')
  }

  function toggleFavorite(id: string): void {
    const wasFavorite = prefs.value.favorites.includes(id)
    prefs.value = { ...prefs.value, favorites: toggleId(prefs.value.favorites, id) }
    persist()
    options.toast(wasFavorite ? '已取消收藏' : '已收藏')
  }

  function rename(session: GatewaySession): void {
    uni.showModal({
      title: '重命名会话',
      editable: true,
      content: session.title === '未命名会话' ? '' : session.title,
      placeholderText: '输入会话标题',
      success: (result) => {
        if (!result.confirm) return
        const title = (result.content || '').trim()
        if (title === '') {
          options.toast('标题不能为空')
          return
        }
        void applyRename(session.id, title)
      },
    })
  }

  async function applyRename(id: string, title: string): Promise<void> {
    try {
      const result = await renameGatewaySession(id, title)
      options.sessions.value = options.sessions.value.map((item) =>
        item.id === id ? { ...item, title: result.title } : item,
      )
      options.toast('已重命名')
    } catch (cause) {
      options.toast(errorText(cause, '重命名失败'))
    }
  }

  function confirmArchive(ids: string[]): void {
    if (ids.length === 0) return
    const title = ids.length === 1 ? '删除聊天' : `归档选中的 ${ids.length} 个会话？`
    const content = ids.length === 1
      ? '确定删除这条聊天？删除后聊天记录会从列表隐藏。'
      : `确定归档选中的 ${ids.length} 个会话？归档后从列表隐藏，聊天记录仍保留在桌面端。`
    uni.showModal({
      title,
      content,
      confirmText: ids.length === 1 ? '删除' : '归档',
      confirmColor: '#d93025',
      success: (result) => {
        if (result.confirm) void archiveSessions(ids)
      },
    })
  }

  async function archiveSessions(ids: string[]): Promise<void> {
    if (deletingId.value !== '' || ids.length === 0) return
    deletingId.value = ids[0] ?? ''
    const archived: string[] = []
    let lastError: unknown = null
    try {
      // 顺序归档：一次点选多个时也不要同时打满中继连接。
      for (const id of ids) {
        try {
          await archiveGatewaySession(id)
          archived.push(id)
        } catch (cause) {
          lastError = cause
        }
      }
      if (archived.length > 0) {
        const removed = new Set(archived)
        options.sessions.value = options.sessions.value.filter((item) => !removed.has(item.id))
        selectedIds.value = selectedIds.value.filter((id) => !removed.has(id))
      }
      if (lastError !== null) {
        options.toast(
          archived.length > 0
            ? `已归档 ${archived.length} 个，其余失败：${errorText(lastError, '请重试')}`
            : errorText(lastError, '归档失败'),
        )
      } else {
        options.toast(archived.length === 1 ? '已删除聊天' : `已归档 ${archived.length} 个会话`)
      }
      if (selectedIds.value.length === 0) exitSelection()
    } finally {
      deletingId.value = ''
    }
  }

  function openActions(session: GatewaySession): void {
    const isPinned = prefs.value.pinned.includes(session.id)
    const isFavorite = prefs.value.favorites.includes(session.id)
    actionSheetSession.value = session
    actionSheetItems.value = [
      { id: 'pin', label: isPinned ? '取消置顶' : '置顶会话' },
      { id: 'favorite', label: isFavorite ? '取消收藏' : '收藏会话' },
      { id: 'rename', label: '重命名' },
      { id: 'select', label: '多选' },
      { id: 'delete', label: '删除聊天', danger: true },
    ]
  }

  function handleAction(id: string): void {
    const session = actionSheetSession.value
    actionSheetSession.value = null
    if (!session) return
    if (id === 'pin') togglePin(session.id)
    else if (id === 'favorite') toggleFavorite(session.id)
    else if (id === 'rename') rename(session)
    else if (id === 'select') {
      enterSelection()
      toggleSelected(session.id)
    } else if (id === 'delete') confirmArchive([session.id])
  }

  function enterSelection(): void {
    selectionMode.value = true
    selectedIds.value = []
  }

  function exitSelection(): void {
    selectionMode.value = false
    selectedIds.value = []
  }

  function toggleSelected(id: string): void {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter((item) => item !== id)
      : [...selectedIds.value, id]
  }

  function isSelected(id: string): boolean {
    return selectedIds.value.includes(id)
  }

  function archiveSelected(): void {
    if (selectedIds.value.length === 0) {
      options.toast('先选择要归档的会话')
      return
    }
    confirmArchive([...selectedIds.value])
  }

  return {
    prefs,
    deletingId,
    selectionMode,
    selectedIds,
    pinned,
    favorites,
    lastRead,
    loadPrefs,
    syncBaseline,
    markRead,
    togglePin,
    toggleFavorite,
    rename,
    openActions,
    actionSheetSession,
    actionSheetItems,
    handleAction,
    enterSelection,
    exitSelection,
    toggleSelected,
    isSelected,
    archiveSelected,
    confirmArchive,
  }
}
