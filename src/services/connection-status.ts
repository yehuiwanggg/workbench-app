import { sessionGeneration } from './token-store'
import { checkWorkbenchConnection, type WorkbenchConnection } from '@/services/workbench-connection'

/** 连续两次失败才判离线时的重试间隔：只吸收一次网络抖动，不让用户等太久。 */
export const CONNECTION_RETRY_DELAY_MS = 600
/** 页面切换、列表刷新会同时触发探测；短时间内的重复请求直接复用结果。 */
const CONNECTION_CACHE_TTL_MS = 1_500

let generation = -1
let inflight: Promise<WorkbenchConnection> | null = null
let cached: { at: number; value: WorkbenchConnection } | null = null

/**
 * 在线探测失败后再确认一次。
 * 公网上一次健康检查失败可能只是连接被丢弃/排队超时，立刻把绿点打成灰会让
 * 用户误以为电脑挂了；连续两次失败才认为真的离线。
 */
export async function probeWithRetry(
  probe: () => Promise<WorkbenchConnection>,
  retryDelayMs = CONNECTION_RETRY_DELAY_MS,
): Promise<WorkbenchConnection> {
  const first = await probe()
  if (first.online) return first
  if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
  return probe()
}

/**
 * 会话页/列表页统一的在线探测入口：并发调用合并成一次、单次抖动重试一次、
 * 结果缓存 1.5 秒。直接各自发健康检查会让本来就慢的中继排队，
 * 越排队越容易超时，表现就是「一操作在线点就变灰」。
 */
export function probeWorkbenchConnection(options: { force?: boolean } = {}): Promise<WorkbenchConnection> {
  if (generation !== sessionGeneration()) {
    resetConnectionCache()
    generation = sessionGeneration()
  }
  if (!options.force && cached !== null && Date.now() - cached.at < CONNECTION_CACHE_TTL_MS) {
    return Promise.resolve(cached.value)
  }
  if (inflight !== null) return inflight
  const task = probeWithRetry(() => checkWorkbenchConnection())
    .then((value) => {
      if (inflight === task) cached = { at: Date.now(), value }
      return value
    })
    .finally(() => {
      if (inflight === task) inflight = null
    })
  inflight = task
  return task
}

/** 某个网关请求刚成功时调用：缓存标回在线，避免马上再打一次健康检查。 */
export function markWorkbenchOnline(): void {
  if (cached === null) return
  cached = { at: Date.now(), value: { ...cached.value, online: true, error: '' } }
}

export function resetConnectionCache(): void {
  cached = null
  inflight = null
}