import { computed, ref, watch, type Ref } from 'vue'
import {
  getGatewayPermissionCatalog,
  listGatewayCommands,
  listGatewayModels,
  selectGatewaySessionModel,
  setGatewaySessionPermission,
  type GatewayCommand,
  type GatewayModelOption,
} from '@/api/gateway'
import type { PickerOption } from '@/components/ChatPicker.vue'
import { errorText } from '@/services/workbench-connection'

/**
 * 权限预置的中文名和一句话说明。DSH 目录给的是部署配置里的英文 name/description，
 * 直接铺到手机界面上像一串配置项，这里按 value 换成用户能读的文案。
 */
const PERMISSION_LABELS: Record<string, string> = {
  'read-only': '只读',
  'workspace-write': '工作区写入',
  'danger-full-access': '完全权限',
  auto: '自动审查',
  custom: '自定义',
}

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  'read-only': '只能读文件和运行只读命令',
  'workspace-write': '工作区内可写，越界操作需要审批',
  'danger-full-access': '文件读写不受限制，也不再弹审批',
  auto: '越界操作交给自动审查判断',
}

export interface DraftModelSelection {
  provider: string
  model: string
  reasoningEffort?: string
}

interface SessionCatalogsOptions {
  sessionId: Ref<string>
  draftMode: Ref<boolean>
  draftModel: Ref<DraftModelSelection | null>
  draftPermission: Ref<string | null>
  online: Ref<boolean>
  toast: (title: string) => void
}

/**
 * 会话的模型/权限目录与选择器，以及斜杠命令目录。
 * 从会话页拆出，避免页面同时承担目录加载、两级选择器和草稿预选。
 */
export function useSessionCatalogs(options: SessionCatalogsOptions) {
  const { sessionId, draftMode, draftModel, draftPermission, online, toast } = options

  const picker = ref<'' | 'model' | 'permission' | 'reasoning'>('')
  const modelOptions = ref<PickerOption[]>([])
  const modelCatalog = ref<GatewayModelOption[]>([])
  const permissionOptions = ref<PickerOption[]>([])
  const modelLabel = ref('默认模型')
  const permissionCurrent = ref('')
  const permissionDefault = ref<string | null>(null)
  const currentModel = ref<DraftModelSelection | null>(null)
  // 选完模型后暂存 provider/model，等用户在二级面板里选完推理等级再一起提交。
  const pendingModel = ref<{ provider: string; model: string; label: string } | null>(null)
  const reasoningOptions = ref<PickerOption[]>([])
  const reasoningCurrent = ref('')

  const permissionLabel = computed(() => {
    if (permissionCurrent.value === '') return '默认权限'
    const loaded = permissionOptions.value.find((item) => item.value === permissionCurrent.value)
    return loaded?.label ?? PERMISSION_LABELS[permissionCurrent.value] ?? permissionCurrent.value
  })

  const pickerOptions = computed(() => {
    if (picker.value === 'model') return modelOptions.value
    if (picker.value === 'reasoning') return reasoningOptions.value
    return permissionOptions.value
  })

  const pickerCurrent = computed(() => {
    if (picker.value === 'permission') return permissionCurrent.value
    if (picker.value === 'reasoning') return reasoningCurrent.value
    const model = currentModel.value
    return model === null ? '' : `${model.provider}\u0000${model.model}`
  })

  const pickerTitle = computed(() => {
    if (picker.value === 'model') return '选择模型'
    if (picker.value === 'reasoning') return '选择推理等级'
    return '权限模式'
  })

  // 斜杠命令候选：会话就绪后读 DSH 命令注册表；失败时输入框回退到内置的 plan/goal/compact。
  const slashCommands = ref<GatewayCommand[]>([])
  // 命令面板每次打开时按需刷新，配 1 分钟缓存，避免桌面端新增命令后手机一直看不到。
  const SLASH_COMMANDS_TTL_MS = 60_000
  let slashCommandsLoadedAt = 0
  async function loadSlashCommands(force = false): Promise<void> {
    const id = sessionId.value
    if (id === '') {
      slashCommands.value = []
      return
    }
    if (!force && Date.now() - slashCommandsLoadedAt < SLASH_COMMANDS_TTL_MS) return
    slashCommandsLoadedAt = Date.now()
    try {
      const list = await listGatewayCommands(id, 6_000)
      if (sessionId.value === id) slashCommands.value = list
    } catch {
      // 老版本桥没有这个路由时保持空列表，输入框会显示内置命令。
      if (sessionId.value === id) slashCommands.value = []
    }
  }
  watch(sessionId, () => {
    slashCommandsLoadedAt = 0
    void loadSlashCommands(true)
  })

  function refreshModelLabel(): void {
    const model = currentModel.value
    if (model === null) {
      modelLabel.value = '默认模型'
      return
    }
    const found = modelCatalog.value.find(
      (item) => item.provider === model.provider && item.model === model.model,
    )
    const effort = model.reasoningEffort
      ? found?.reasoning?.efforts.find((item) => item.id === model.reasoningEffort)
      : undefined
    // 目录加载完后仍找不到，说明桌面端当前的 provider 已被移除，提示用户重新选可用模型。
    modelLabel.value = found
      ? `${found.name}${effort ? ` · ${effort.name}` : ''}`
      : modelOptions.value.length > 0
        ? '请选择模型'
        : model.model
  }

  /** 把会话摘要里的模型/权限同步到当前选择（load 和低频 meta 同步共用）。 */
  function syncSessionSelection(
    model: DraftModelSelection | null | undefined,
    permission: string | null | undefined,
  ): void {
    currentModel.value = model ?? null
    permissionCurrent.value = permission ?? ''
    refreshModelLabel()
  }

  /**
   * 目录一次取回缓存住：模型目录会走一次上游探测，权限目录跟着插件挂载变化，
   * 都不适合在每次开下拉时现拉。
   */
  async function loadCatalogs(): Promise<void> {
    const tasks: Array<Promise<unknown>> = []
    if (modelOptions.value.length === 0) {
      tasks.push(listGatewayModels().then((models) => {
        modelCatalog.value = models
        modelOptions.value = models.map((item) => ({
          value: `${item.provider}\u0000${item.model}`,
          label: item.name,
          // 模型按 provider 分组，组标题显示一次，避免每行都重复一遍 provider 名。
          ...(item.providerName ? { group: item.providerName } : {}),
        }))
        refreshModelLabel()
      }).catch(() => {
        // 模型目录拉不到不影响聊天，打开下拉时会再试一次。
      }))
    }
    if (permissionOptions.value.length === 0) {
      tasks.push(getGatewayPermissionCatalog().then((catalog) => {
        permissionDefault.value = catalog.defaultPreset
        permissionOptions.value = catalog.options.map((option) => ({
          value: option.value,
          label: PERMISSION_LABELS[option.value] ?? option.name,
          ...(PERMISSION_DESCRIPTIONS[option.value] ? { description: PERMISSION_DESCRIPTIONS[option.value] } : {}),
        }))
      }).catch(() => {
        // 权限插件没挂载时目录为空，下拉里会显示空提示。
      }))
    }
    await Promise.all(tasks)
  }

  async function openPicker(kind: 'model' | 'permission'): Promise<void> {
    // 切换模型/权限都要写回桌面端，离线时做不了，直接给原因而不是打开一个空面板。
    if (!online.value) {
      toast('工作台离线，暂时不能修改')
      return
    }
    picker.value = kind
    // 模型目录会跟着桌面端配置变化，每次打开模型选择都重新拉一次，避免手机一直显示旧 provider。
    const stale = kind === 'model' ? modelOptions.value.length === 0 : permissionOptions.value.length === 0
    if (kind === 'model') {
      modelOptions.value = []
      modelCatalog.value = []
    }
    if (stale || kind === 'model') await loadCatalogs()
  }

  function closePicker(): void {
    picker.value = ''
    if (pendingModel.value !== null) {
      pendingModel.value = null
      reasoningOptions.value = []
      reasoningCurrent.value = ''
    }
  }

  async function chooseOption(value: string): Promise<void> {
    if (picker.value === 'model') {
      await chooseModel(value)
      return
    }
    if (picker.value === 'reasoning') {
      await applyReasoning(value)
      return
    }
    if (picker.value === 'permission') {
      await applyPermission(value)
    }
  }

  /** 模型选完先看目录里有没有推理等级；有就进第二级，没有就直接提交。 */
  async function chooseModel(value: string): Promise<void> {
    const [provider, model] = value.split('\u0000')
    if (!provider || !model) return
    const option = modelCatalog.value.find((item) => item.provider === provider && item.model === model)
    const efforts = option?.reasoning?.efforts ?? []
    picker.value = ''
    if (efforts.length > 1) {
      pendingModel.value = { provider, model, label: option?.name ?? model }
      reasoningOptions.value = efforts.map((effort) => ({
        value: effort.id,
        label: effort.name,
        ...(effort.description ? { description: effort.description } : {}),
      }))
      reasoningCurrent.value =
        currentModel.value?.provider === provider && currentModel.value.model === model
          ? currentModel.value.reasoningEffort ?? option?.reasoning?.defaultEffort ?? ''
          : option?.reasoning?.defaultEffort ?? ''
      picker.value = 'reasoning'
      return
    }
    const effort = efforts.length === 1 ? efforts[0]?.id : option?.reasoning?.defaultEffort
    await applyModelSelection(provider, model, effort)
  }

  async function applyReasoning(value: string): Promise<void> {
    const target = pendingModel.value
    if (target === null) return
    picker.value = ''
    await applyModelSelection(target.provider, target.model, value)
  }

  async function applyModelSelection(provider: string, model: string, reasoningEffort?: string): Promise<void> {
    pendingModel.value = null
    reasoningOptions.value = []
    reasoningCurrent.value = ''
    // 草稿会话还没落库：只记本地，等创建会话后再写回，避免 /sessions//model 404。
    if (draftMode.value) {
      draftModel.value = { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
      currentModel.value = { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
      refreshModelLabel()
      return
    }
    try {
      const result = await selectGatewaySessionModel(sessionId.value, {
        provider,
        model,
        ...(reasoningEffort ? { reasoningEffort } : {}),
      })
      currentModel.value = {
        provider: result.selected.provider,
        model: result.selected.model,
        ...(result.selected.reasoningEffort ? { reasoningEffort: result.selected.reasoningEffort } : {}),
      }
      refreshModelLabel()
    } catch (cause) {
      toast(errorText(cause, '切换模型失败'))
    }
  }

  /**
   * 手机端权限和桌面完全同源：写进会话的权限事件，桌面端立刻读到同一份。
   * 完全权限和自动审查会放宽沙箱与审批，动手前必须让用户再确认一次。
   */
  async function applyPermission(value: string): Promise<void> {
    picker.value = ''
    if (value === permissionCurrent.value) return
    if (value === 'danger-full-access' || value === 'auto') {
      const confirmed = await new Promise<boolean>((resolve) => {
        uni.showModal({
          title: value === 'auto' ? '切换到自动审查？' : '切换到完全权限？',
          content: value === 'auto'
            ? '越界操作改由自动审查判断，不再逐条询问你。'
            : '本机文件读写不再受沙箱限制，危险操作也不再逐条审批。',
          confirmText: '切换',
          cancelText: '取消',
          confirmColor: '#dc2626',
          success: (result) => resolve(result.confirm),
          fail: () => resolve(false),
        })
      })
      if (!confirmed) return
    }
    // 草稿会话只记本地，创建后再写回。
    if (draftMode.value) {
      draftPermission.value = value
      permissionCurrent.value = value
      return
    }
    try {
      const result = await setGatewaySessionPermission(sessionId.value, value)
      permissionCurrent.value = result.current
    } catch (cause) {
      toast(errorText(cause, '切换权限失败'))
    }
  }

  return {
    picker,
    modelOptions,
    permissionOptions,
    modelLabel,
    permissionCurrent,
    currentModel,
    permissionLabel,
    pickerOptions,
    pickerCurrent,
    pickerTitle,
    slashCommands,
    loadSlashCommands,
    loadCatalogs,
    refreshModelLabel,
    syncSessionSelection,
    openPicker,
    closePicker,
    chooseOption,
  }
}
