import { computed, ref, type ComputedRef, type Ref } from 'vue'
import {
  archiveGatewaySession,
  listGatewaySessions,
  listGatewaySubagents,
  renameGatewaySession,
  type GatewaySubagent,
} from '@/api/gateway'
import type { MoreMenuItem } from '@/components/SessionMoreMenu.vue'
import { errorText } from '@/services/workbench-connection'
import { projectName } from '@/utils/project-name'

interface SessionMenusOptions {
  sessionId: Ref<string>
  readOnly: ComputedRef<boolean>
  draftMode: Ref<boolean>
  title: Ref<string>
  currentCwd: Ref<string>
  toast: (title: string) => void
  refresh: (force?: boolean) => Promise<unknown>
}

/**
 * 会话页的「…」菜单、顶部项目切换和子智能体气泡。
 * 只处理弹层状态与对应动作，不碰时间线和实时流。
 */
/**
 * 气泡菜单的最大高度：项目多的会话在小窗里会把菜单撑到屏幕底边。
 * 取「可视剩余高度」和「窗口高度的 55%」中较小者，列表在菜单内部滚动；
 * 再给一个保底高度，避免极扁窗口里菜单只剩一条缝。
 */
function menuMaxHeight(top: number, windowHeight: number): number {
  const available = Math.max(0, windowHeight - top - 22)
  const preferred = Math.round(windowHeight * 0.55)
  return Math.max(120, Math.min(available, preferred))
}

function currentMenuHeight(top: number): number {
  try {
    const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
    return menuMaxHeight(top, Number(info.windowHeight) || 600)
  } catch {
    return menuMaxHeight(top, 600)
  }
}

export function useSessionMenus(options: SessionMenusOptions) {
  const { sessionId, readOnly, draftMode, title, currentCwd, toast } = options

  // 子智能体弹层：位置贴着头部下沿，列表高度按剩余视口限制。
  const subagents = ref<GatewaySubagent[]>([])
  const showSubagents = ref(false)
  const subagentTop = ref(0)
  const subagentMaxHeight = ref(0)
  // 「…」气泡菜单：位置按三个点的实际位置量，点外面关闭。
  const showMoreMenu = ref(false)
  const moreMenuTop = ref(0)
  const moreMenuRight = ref(0)
  const moreMenuMaxHeight = ref(0)
  // 顶部项目切换：列出当前工作台各项目的最近活跃会话。
  const showProjectMenu = ref(false)
  const projectMenuTop = ref(0)
  const projectMenuRight = ref(0)
  const projectMenuMaxHeight = ref(0)
  const projectMenuItems = ref<MoreMenuItem[]>([])
  const projectChoices = ref<Array<{ cwd: string; sessionId: string }>>([])

  const moreMenuItems = computed<MoreMenuItem[]>(() =>
    readOnly.value
      ? [{ key: 'refresh', label: '刷新会话' }]
      : [
          { key: 'new', label: '新建会话' },
          { key: 'rename', label: '重命名会话' },
          { key: 'schedule', label: '定时任务' },
          { key: 'archive', label: '归档会话' },
          { key: 'refresh', label: '刷新会话' },
        ],
  )

  function back(): void {
    uni.navigateBack({
      delta: 1,
      fail: () => uni.reLaunch({ url: '/pages/shell/index' }),
    })
  }

  /** 新建会话：复用草稿页，第一条消息发出后才真正建会话。 */
  function startNewSession(): void {
    showMoreMenu.value = false
    uni.redirectTo({ url: '/pages/session/index?draft=1' })
  }

  async function refreshSubagents(): Promise<void> {
    if (readOnly.value || sessionId.value === '') return
    try {
      subagents.value = await listGatewaySubagents(sessionId.value, 8_000)
    } catch {
      // 子智能体目录读不到不影响聊天，下一轮再试。
    }
  }

  function measureSubagentAnchor(): Promise<void> {
    return new Promise((resolve) => {
      const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
      const windowHeight = Number(info.windowHeight) || 600
      const fallback = (): void => {
        const status = Number(info.statusBarHeight) || 0
        const rpx = (Number(info.windowWidth) || 375) / 750
        subagentTop.value = status + 104 * rpx
        subagentMaxHeight.value = Math.max(240, windowHeight - subagentTop.value - 16)
        resolve()
      }
      try {
        uni.createSelectorQuery()
          .select('.cw-head')
          .boundingClientRect((result) => {
            const rect = Array.isArray(result) ? result[0] : result
            const bottom = rect && typeof rect.bottom === 'number' ? rect.bottom : 0
            if (bottom <= 0) {
              fallback()
              return
            }
            subagentTop.value = bottom + 6
            subagentMaxHeight.value = Math.max(240, windowHeight - subagentTop.value - 16)
            resolve()
          })
          .exec()
      } catch {
        fallback()
      }
    })
  }

  async function toggleSubagents(): Promise<void> {
    if (showSubagents.value) {
      showSubagents.value = false
      return
    }
    await measureSubagentAnchor()
    showSubagents.value = true
    void refreshSubagents()
  }

  function openSubagent(child: GatewaySubagent): void {
    showSubagents.value = false
    const name = child.label || child.name || '子智能体'
    uni.navigateTo({
      url: `/pages/session/index?id=${encodeURIComponent(child.id)}&parent=${encodeURIComponent(sessionId.value)}&mode=${encodeURIComponent(child.mode)}&name=${encodeURIComponent(name)}`,
    })
  }

  /** 顶部项目下拉：列出当前工作台各项目的最近活跃会话，位置贴着副标题。 */
  async function openProjectPicker(): Promise<void> {
    if (readOnly.value) return
    let list: Awaited<ReturnType<typeof listGatewaySessions>>
    try {
      list = await listGatewaySessions()
    } catch (cause) {
      toast(errorText(cause, '加载项目失败'))
      return
    }
    const latest = new Map<string, { name: string; sessionId: string; stamp: number }>()
    for (const item of list) {
      const cwd = (item.cwd || '').trim()
      if (cwd === '') continue
      // 运行中的会话优先，其余按最后回复/更新时间取最近一条。
      const stamp = item.running ? Number.MAX_SAFE_INTEGER : item.lastReplyAt ?? item.updatedAt ?? 0
      const known = latest.get(cwd)
      if (!known || stamp > known.stamp) {
        latest.set(cwd, { name: projectName(cwd), sessionId: item.id, stamp })
      }
    }
    const entries = Array.from(latest.entries()).sort((a, b) => b[1].stamp - a[1].stamp)
    if (entries.length === 0) {
      toast('还没有可切换的项目')
      return
    }
    projectChoices.value = entries.map(([cwd, value]) => ({ cwd, sessionId: value.sessionId }))
    projectMenuItems.value = entries.map(([cwd, value]) => ({ key: cwd, label: value.name }))
    try {
      uni.createSelectorQuery()
        .select('.cw-sub')
        .boundingClientRect((result) => {
          const rect = Array.isArray(result) ? result[0] : result
          const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
          const width = Number(info.windowWidth) || 375
          const height = Number(info.windowHeight) || 600
          const top = rect && typeof rect.bottom === 'number' && rect.bottom > 0 ? rect.bottom + 6 : (Number(info.statusBarHeight) || 0) + 44
          projectMenuTop.value = top
          projectMenuRight.value =
            rect && typeof rect.right === 'number' && rect.right > 0 ? Math.max(8, width - rect.right) : 12
          projectMenuMaxHeight.value = menuMaxHeight(top, height)
          showProjectMenu.value = true
        })
        .exec()
    } catch {
      projectMenuTop.value = 88
      projectMenuRight.value = 12
      projectMenuMaxHeight.value = currentMenuHeight(88)
      showProjectMenu.value = true
    }
  }

  /** 切项目：直接跳该项目最近活跃的会话，替换当前页，避免返回栈越堆越深。 */
  function switchProject(cwd: string): void {
    showProjectMenu.value = false
    if (cwd === currentCwd.value) return
    const choice = projectChoices.value.find((item) => item.cwd === cwd)
    if (!choice) {
      toast('该项目还没有会话')
      return
    }
    uni.redirectTo({ url: `/pages/session/index?id=${encodeURIComponent(choice.sessionId)}` })
  }

  function more(): void {
    try {
      uni.createSelectorQuery()
        .select('.cw-more')
        .boundingClientRect((result) => {
          const rect = Array.isArray(result) ? result[0] : result
          const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
          const width = Number(info.windowWidth) || 375
          const height = Number(info.windowHeight) || 600
          const status = Number(info.statusBarHeight) || 0
          const top = rect && typeof rect.bottom === 'number' && rect.bottom > 0 ? rect.bottom + 6 : status + 56
          moreMenuTop.value = top
          moreMenuRight.value =
            rect && typeof rect.right === 'number' && rect.right > 0 ? Math.max(8, width - rect.right) : 12
          moreMenuMaxHeight.value = menuMaxHeight(top, height)
          showMoreMenu.value = true
        })
        .exec()
    } catch {
      moreMenuTop.value = 96
      moreMenuRight.value = 12
      moreMenuMaxHeight.value = currentMenuHeight(96)
      showMoreMenu.value = true
    }
  }

  /** 气泡菜单选中项：关掉气泡再执行，避免弹窗把气泡留在最上层。 */
  function selectMore(key: string): void {
    showMoreMenu.value = false
    if (key === 'new') startNewSession()
    else if (key === 'rename') renameCurrentSession()
    else if (key === 'schedule') openSchedules()
    else if (key === 'archive') archiveCurrentSession()
    else if (key === 'refresh') void options.refresh(true)
  }

  /** 定时任务：在当前会话打开调度页；草稿会话还没有 id，先发消息。 */
  function openSchedules(): void {
    if (draftMode.value || sessionId.value === '') {
      toast('发送第一条消息后才能设置定时任务')
      return
    }
    uni.navigateTo({
      url: `/pages/schedules/index?sessionId=${encodeURIComponent(sessionId.value)}&title=${encodeURIComponent(title.value)}`,
    })
  }

  /** 重命名会话：草稿还没有会话 id，等第一条消息发出去再改。 */
  function renameCurrentSession(): void {
    if (draftMode.value || sessionId.value === '') {
      toast('发送第一条消息后才能重命名')
      return
    }
    uni.showModal({
      title: '重命名会话',
      editable: true,
      content: title.value === '会话' ? '' : title.value,
      placeholderText: '输入会话标题',
      success: (result) => {
        if (!result.confirm) return
        const text = (result.content || '').trim()
        if (text === '') {
          toast('标题不能为空')
          return
        }
        void applySessionTitle(text)
      },
    })
  }

  async function applySessionTitle(text: string): Promise<void> {
    try {
      const result = await renameGatewaySession(sessionId.value, text)
      title.value = result.title
      toast('已重命名')
    } catch (cause) {
      toast(errorText(cause, '重命名失败'))
    }
  }

  /** 归档会话：和 DSH 桌面端一致，归档后从列表隐藏，聊天记录仍保留。 */
  function archiveCurrentSession(): void {
    if (draftMode.value) {
      back()
      return
    }
    uni.showModal({
      title: '归档会话？',
      content: '归档后从会话列表隐藏，聊天记录仍保留在桌面端。',
      confirmText: '归档',
      success: (result) => {
        if (result.confirm) void applyArchiveSession()
      },
    })
  }

  async function applyArchiveSession(): Promise<void> {
    try {
      await archiveGatewaySession(sessionId.value)
      toast('已归档')
      setTimeout(back, 400)
    } catch (cause) {
      toast(errorText(cause, '归档失败'))
    }
  }

  return {
    subagents,
    showSubagents,
    subagentTop,
    subagentMaxHeight,
    showMoreMenu,
    moreMenuTop,
    moreMenuRight,
    moreMenuMaxHeight,
    moreMenuItems,
    showProjectMenu,
    projectMenuTop,
    projectMenuRight,
    projectMenuMaxHeight,
    projectMenuItems,
    projectChoices,
    back,
    refreshSubagents,
    toggleSubagents,
    openSubagent,
    openProjectPicker,
    switchProject,
    more,
    selectMore,
    startNewSession,
    renameCurrentSession,
    applySessionTitle,
    archiveCurrentSession,
    applyArchiveSession,
  }
}
