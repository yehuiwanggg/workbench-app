import { computed, ref } from 'vue'
import { ApiError } from '@/api/http'
import { bindWorkbench, confirmPairingByCode, deleteWorkbench, listWorkbenches } from '@/api/workbenches'
import type { WorkbenchSummary } from '@/types/control-plane'
import { detectDeviceName, loadOrCreateDeviceIdentity } from '@/services/device-identity'
import {
  currentBinding,
  exchangeDeviceToken,
  isRelayGateway,
  listBindings,
  normalizeGatewayUrl,
  removeBinding,
  setCurrentBinding,
  upsertBinding,
} from '@/services/bindings'
import { getServerUrl, sessionGeneration } from '@/services/token-store'
import { resetConnectionCache } from '@/services/connection-status'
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
  // 账号下已注册、但这台手机还没绑定的工作台：重装或换机后用来一键恢复。
  const available = ref<WorkbenchSummary[]>([])
  const bindingId = ref('')
  const bindError = ref('')
  // 删除工作台请求进行中的 id：按钮立即置灰并拦住重复点击。
  const removingId = ref('')
  const removeError = ref('')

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
    const owner = sessionGeneration()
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
      // 控制面会优先给隧道地址（能走 SSE），失败时用中继地址回退。
      const relayGatewayUrl = paired.workbench.relayGatewayUrl
        ? normalizeGatewayUrl(paired.workbench.relayGatewayUrl)
        : undefined
      const grant = await exchangeDeviceToken({
        gatewayUrl,
        relayGatewayUrl,
        pairingGrant: paired.pairingGrant,
        deviceName,
      })
      if (owner !== sessionGeneration()) return false
      upsertBinding({
        id: paired.workbench.id,
        name: paired.workbench.name,
        gatewayUrl: grant.gatewayUrl || gatewayUrl,
        relayGatewayUrl,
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

  /**
   * 删除账号下的一条工作台记录：服务端删除后，本机的绑定/设备授权也一并清掉；
   * 如果删的是当前工作台，自动切到剩下的第一台，避免页面停在不可用的绑定上。
   */
  async function removeWorkbench(workbenchId: string): Promise<boolean> {
    const owner = sessionGeneration()
    if (removingId.value !== '') return false
    removingId.value = workbenchId
    removeError.value = ''
    try {
      await deleteWorkbench(workbenchId)
      if (owner !== sessionGeneration()) return false
      const bindings = listBindings()
      if (bindings.some((item) => item.id === workbenchId)) {
        removeBinding(workbenchId)
        const remaining = bindings.filter((item) => item.id !== workbenchId)
        if (remaining.length > 0) setCurrentBinding(remaining[0]!.id)
        resetConnectionCache()
      }
      currentId.value = currentBinding()?.id ?? ''
      await load()
      return true
    } catch (value) {
      removeError.value = value instanceof ApiError || value instanceof Error
        ? value.message
        : describeConnectionError(value)
      return false
    } finally {
      removingId.value = ''
    }
  }

  /**
   * 免配对码恢复绑定：账号登录态已证明身份，直接向控制面要这台工作台的 pairingGrant。
   * 一台手机可以依次绑定多台电脑；绑定成功就切到该工作台。
   */
  async function bindExisting(workbench: WorkbenchSummary): Promise<boolean> {
    const owner = sessionGeneration()
    if (bindingId.value !== '') return false
    bindingId.value = workbench.id
    bindError.value = ''
    try {
      const deviceName = detectDeviceName()
      const paired = await bindWorkbench({
        workbenchId: workbench.id,
        deviceName,
        devicePublicKey: loadOrCreateDeviceIdentity().publicKey,
      })
      const gatewayUrl = paired.workbench.gatewayUrl
      if (!gatewayUrl) {
        bindError.value = '这台工作台还没有上报网关地址，先确认电脑端在线并开启手机远程'
        return false
      }
      const relayGatewayUrl = paired.workbench.relayGatewayUrl
        ? normalizeGatewayUrl(paired.workbench.relayGatewayUrl)
        : undefined
      const grant = await exchangeDeviceToken({
        gatewayUrl,
        relayGatewayUrl,
        pairingGrant: paired.pairingGrant,
        deviceName,
      })
      if (owner !== sessionGeneration()) return false
      upsertBinding({
        id: paired.workbench.id,
        name: paired.workbench.name,
        gatewayUrl: grant.gatewayUrl || gatewayUrl,
        relayGatewayUrl,
        deviceToken: grant.deviceToken,
        deviceId: grant.deviceId,
        pairedAt: new Date().toISOString(),
      })
      setCurrentBinding(paired.workbench.id)
      resetConnectionCache()
      currentId.value = paired.workbench.id
      await load()
      return true
    } catch (value) {
      bindError.value =
        value instanceof ApiError || value instanceof Error
          ? value.message
          : describeConnectionError(value)
      return false
    } finally {
      bindingId.value = ''
    }
  }

  /**
 * 旧绑定存的是控制面中继地址；控制面改成优先下发隧道地址后，这里静默升级，
 * 老用户不用重新配对就能拿到 SSE 直连。失败时保持原地址。
 */
  async function upgradeRelayBindings(workbenches: WorkbenchSummary[]): Promise<void> {
    const bindings = listBindings().filter((item) => isRelayGateway(item.gatewayUrl))
    if (bindings.length === 0) return
    try {
      const reported = new Map(workbenches.map((item) => [item.id, item.gatewayUrl ?? '']))
      const server = getServerUrl().replace(/\/+$/, '')
      for (const binding of bindings) {
        const tunnel = normalizeGatewayUrl(reported.get(binding.id) ?? '')
        // 只升级到隧道地址；控制面还没上报时保持中继。
        if (tunnel === '' || isRelayGateway(tunnel)) continue
        upsertBinding({
          ...binding,
          gatewayUrl: tunnel,
          relayGatewayUrl: `${server}/cp/v1/gateway/${binding.id}/remote-gateway`,
        })
      }
    } catch {
      // 控制面不可达时保持现有中继绑定，不影响本地探活。
    }
  }

  async function load(): Promise<void> {
    if (inFlight) return
    inFlight = true
    const owner = sessionGeneration()
    const token = ++loadToken
    error.value = ''
    if (!loadedOnce.value) loading.value = true
    try {
      // 账号下的工作台列表一次拿全：既用于升级旧中继绑定，也用于发现未绑定的工作台。
      let serverList: WorkbenchSummary[] = []
      try {
        serverList = await listWorkbenches()
      } catch {
        // 控制面不可达时只影响恢复入口，本地已有绑定照常展示。
      }
      if (owner !== sessionGeneration()) return
      await upgradeRelayBindings(serverList)
      const list = await listBoundWorkbenches()
      if (token !== loadToken) return
      rows.value = list
      const boundIds = new Set(listBindings().map((item) => item.id))
      available.value = serverList.filter((item) => !boundIds.has(item.id))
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
    // 在线探测按当前绑定缓存，切台后必须清掉，否则会话页会短暂显示上一台的名字/状态。
    resetConnectionCache()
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
    available,
    bindingId,
    bindError,
    bindExisting,
    removingId,
    removeError,
    removeWorkbench,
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
