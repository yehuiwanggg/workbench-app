import { computed, ref } from 'vue'
import { ApiError } from '@/api/http'
import { confirmPairingByCode } from '@/api/workbenches'
import { detectDeviceName, loadOrCreateDeviceIdentity } from '@/services/device-identity'
import {
  currentBinding,
  exchangeDeviceToken,
  setCurrentBinding,
  upsertBinding,
} from '@/services/bindings'
import {
  describeConnectionError,
  listBoundWorkbenches,
  type BoundWorkbenchRow,
} from '@/services/workbench-connection'
import { getWorkbenchAlias, setWorkbenchAlias, workbenchLabel } from '@/services/workbench-alias'

export function useWorkbenches() {
  const rows = ref<BoundWorkbenchRow[]>([])
  const loading = ref(true)
  const error = ref('')
  const loadedOnce = ref(false)
  const currentId = ref(currentBinding()?.id ?? '')

  const onlineCount = computed(() => rows.value.filter((row) => row.online).length)

  // 工作台列表会并行探测每台机器的健康状态，耗时不一；只认最后一次刷新。
  let loadToken = 0
  // onShow 与子组件 onMounted 在 H5 上可能各触发一次；同一时刻只放行一个请求。
  let inFlight = false

  // 备注存在本地存储里，不是响应式数据；保存后 +1 让卡片名称重新计算一次。
  const aliasTick = ref(0)
  const editingId = ref('')
  const aliasDraft = ref('')

  const editing = computed(() => rows.value.find((row) => isEditing(row)) ?? null)

  function label(row: BoundWorkbenchRow): string {
    void aliasTick.value
    return workbenchLabel(row.binding.id, row.binding.name, currentId.value)
  }

  function isEditing(row: BoundWorkbenchRow): boolean {
    return editingId.value === row.binding.id
  }

  /** 状态行拼成一整段文本：<text> 里再嵌 <text> 时 app-plus 会换行，拆行后单行省略失效。 */
  function metaText(row: BoundWorkbenchRow): string {
    if (row.online) return '正在运行'
    return row.error || '没有响应'
  }

  function openRename(row: BoundWorkbenchRow): void {
    editingId.value = row.binding.id
    aliasDraft.value = getWorkbenchAlias([row.binding.id, row.binding.name])
  }

  function cancelRename(): void {
    editingId.value = ''
    aliasDraft.value = ''
  }

  function saveRename(row: BoundWorkbenchRow | null): void {
    if (!row) return
    setWorkbenchAlias([row.binding.id, row.binding.name], aliasDraft.value)
    aliasTick.value += 1
    cancelRename()
  }

  // 新增工作台只认电脑端显示的 6 位配对码：手机不必先在列表里找到那台机器，
  // 控制面会在账号名下的待确认配对里按码匹配。
  const adding = ref(false)
  const codeDraft = ref('')
  const deviceDraft = ref('')
  const addBusy = ref(false)
  const addError = ref('')

  const canAdd = computed(
    () => /^\d{6}$/.test(codeDraft.value) && deviceDraft.value.trim().length > 0 && !addBusy.value,
  )

  function openAdd(): void {
    adding.value = true
    codeDraft.value = ''
    deviceDraft.value = detectDeviceName()
    addError.value = ''
  }

  function cancelAdd(): void {
    if (addBusy.value) return
    adding.value = false
    addError.value = ''
  }

  function onCodeInput(value: string): void {
    codeDraft.value = value.replace(/\D/g, '').slice(0, 6)
  }

  /** 配对成功返回 true，由页面负责跳到会话列表；失败把原因留在表单里。 */
  async function submitAdd(): Promise<boolean> {
    if (!canAdd.value) return false
    addBusy.value = true
    addError.value = ''
    try {
      const deviceName = deviceDraft.value.trim()
      const paired = await confirmPairingByCode({
        code: codeDraft.value,
        deviceName,
        devicePublicKey: loadOrCreateDeviceIdentity().publicKey,
      })
      const gatewayUrl = paired.workbench.gatewayUrl
      if (!gatewayUrl) {
        addError.value = '这台工作台还没有上报网关地址，先确认电脑端在线并开启手机远程'
        return false
      }
      // 配对凭证只有 2 分钟有效期，拿到后立刻换成网关的长期设备令牌。
      const grant = await exchangeDeviceToken({
        gatewayUrl,
        pairingGrant: paired.pairingGrant,
        deviceName,
      })
      upsertBinding({
        id: paired.workbench.id,
        name: paired.workbench.name,
        gatewayUrl: grant.gatewayUrl || gatewayUrl,
        deviceToken: grant.deviceToken,
        deviceId: grant.deviceId,
        pairedAt: new Date().toISOString(),
      })
      currentId.value = paired.workbench.id
      adding.value = false
      return true
    } catch (value) {
      addError.value =
        value instanceof ApiError || value instanceof Error
          ? value.message
          : describeConnectionError(value)
      return false
    } finally {
      addBusy.value = false
    }
  }

  async function load(): Promise<void> {
    if (inFlight) return
    inFlight = true
    const token = ++loadToken
    error.value = ''
    if (!loadedOnce.value) loading.value = true
    try {
      const list = await listBoundWorkbenches()
      if (token !== loadToken) return
      rows.value = list
      currentId.value = currentBinding()?.id ?? ''
      loadedOnce.value = true
    } catch (value) {
      if (token !== loadToken) return
      error.value = value instanceof Error ? value.message : '读取工作台失败，请稍后重试'
    } finally {
      if (token === loadToken) {
        loading.value = false
      }
      inFlight = false
    }
  }

  function select(row: BoundWorkbenchRow): void {
    // 点哪台就切到哪台：手机同一时刻只跟一个工作台通信，切过去再回会话列表。
    setCurrentBinding(row.binding.id)
    currentId.value = row.binding.id
  }

  return {
    rows,
    loading,
    error,
    onlineCount,
    currentId,
    editing,
    aliasDraft,
    adding,
    codeDraft,
    deviceDraft,
    addBusy,
    addError,
    canAdd,
    label,
    metaText,
    openRename,
    cancelRename,
    saveRename,
    openAdd,
    cancelAdd,
    onCodeInput,
    submitAdd,
    load,
    select,
  }
}
