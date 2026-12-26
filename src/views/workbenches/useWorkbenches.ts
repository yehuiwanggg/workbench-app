import { computed, ref } from 'vue'
import { ApiError } from '@/api/http'
import { bindWorkbench, deleteWorkbench, listWorkbenches, revokeWorkbenchGrant } from '@/api/workbenches'
import type { WorkbenchSummary } from '@/types/control-plane'
import { detectDeviceName, loadOrCreateDeviceIdentity } from '@/services/device-identity'
import {
  currentBinding,
  exchangeDeviceToken,
  listBindings,
  relayUrlFor,
  removeBinding,
  setCurrentBinding,
  upsertBinding,
} from '@/services/bindings'
import { sessionGeneration } from '@/services/token-store'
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
  // 「仅断开本台」进行中的工作台 id。
  const disconnectingId = ref('')
  const disconnectError = ref('')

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
    // 不能用 currentId 兜底：那会把“当前工作台”的备注套到别的行上（两台都显示同一个名字）。
    return workbenchLabel(row.binding.id, row.binding.name)
  }

  function isEditing(row: BoundWorkbenchRow): boolean {
    return editingId.value === row.binding.id
  }

  function metaText(row: BoundWorkbenchRow): string {
    const heartbeat = row.summary?.online
    const relay = row.summary?.relayOnline
    return [
      heartbeat == null ? '心跳未知' : heartbeat ? '心跳正常' : '心跳超时',
      relay == null ? '中继未知' : relay ? '中继在线' : '中继离线',
      row.gatewayAvailable ? '网关可用' : '网关不可用',
    ].join(' · ')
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
   * 仅断开本机与这台工作台的连接：服务端撤销本机对该工作台的授权，
   * 工作台仍保留在账号下，之后可以在「账号下的工作台」重新连接。
   */
  async function disconnectWorkbench(workbenchId: string): Promise<boolean> {
    if (disconnectingId.value !== '') return false
    const binding = listBindings().find((item) => item.id === workbenchId)
    if (!binding) {
      removeBinding(workbenchId)
      currentId.value = currentBinding()?.id ?? ''
      return true
    }
    const owner = sessionGeneration()
    disconnectingId.value = workbenchId
    disconnectError.value = ''
    try {
      try {
        await revokeWorkbenchGrant(workbenchId, binding.deviceId)
      } catch (value) {
        // 授权已被撤销/工作台已删除时仍然清掉本地绑定，避免死绑定留在手机上。
        if (!(value instanceof ApiError) || value.statusCode !== 404) throw value
      }
      if (owner !== sessionGeneration()) return false
      removeBinding(workbenchId)
      resetConnectionCache()
      currentId.value = currentBinding()?.id ?? ''
      await load()
      return true
    } catch (value) {
      disconnectError.value = value instanceof Error ? value.message : describeConnectionError(value)
      return false
    } finally {
      disconnectingId.value = ''
    }
  }

  /**
   * 账号绑定工作台：登录态已证明身份，直接向控制面要这台工作台的 pairingGrant。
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
      if (paired.workbench.id !== workbench.id) throw new Error('返回的工作台与所选工作台不匹配')
      if (owner !== sessionGeneration()) return false
      const gatewayUrl = relayUrlFor(paired.workbench.id)
      const grant = await exchangeDeviceToken({
        workbenchId: paired.workbench.id,
        pairingGrant: paired.pairingGrant,
        deviceName,
      })
      if (owner !== sessionGeneration()) return false
      upsertBinding({
        id: paired.workbench.id,
        name: paired.workbench.name,
        gatewayUrl,
        relayGatewayUrl: gatewayUrl,
        deviceToken: grant.deviceToken,
        deviceId: grant.deviceId,
        pairedAt: new Date().toISOString(),
      })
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

  async function load(): Promise<void> {
    if (inFlight) return
    inFlight = true
    const owner = sessionGeneration()
    const token = ++loadToken
    error.value = ''
    if (!loadedOnce.value) loading.value = true
    try {
      let serverList: WorkbenchSummary[] = []
      try {
        serverList = await listWorkbenches()
      } catch {
        // 控制面不可达时只影响恢复入口，本地已有绑定照常展示。
      }
      if (owner !== sessionGeneration()) return
      const list = await listBoundWorkbenches()
      if (token !== loadToken || owner !== sessionGeneration()) return
      const byId = new Map(serverList.map((item) => [item.id, item]))
      rows.value = list.map((row) => ({ ...row, summary: byId.get(row.binding.id) }))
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
    available,
    bindingId,
    bindError,
    bindExisting,
    removingId,
    removeError,
    disconnectingId,
    disconnectError,
    disconnectWorkbench,
    removeWorkbench,
    label,
    metaText,
    openRename,
    cancelRename,
    saveRename,
    load,
    select,
  }
}
