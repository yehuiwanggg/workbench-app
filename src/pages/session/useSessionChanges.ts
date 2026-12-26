import { ref, type Ref } from 'vue'
import { getGatewayChanges, type GatewayChangesSummary, type GatewayTimelineItem } from '@/api/gateway'

interface SessionChangesOptions {
  sessionId: Ref<string>
  messages: Ref<Array<{ role: string }>>
  /** 某条消息前执行面板挂的 workspace/changes 事件 seq。 */
  panelChangesSeqAt: (index: number) => number | undefined
}

/**
 * 每轮文件改动摘要：按事件 seq 缓存，并发最多 3 个拉取；
 * changesForRun 从消息往前找本轮执行面板，把改动清单挂在回复末尾。
 */
export function useSessionChanges(options: SessionChangesOptions) {
  const { sessionId, messages } = options
  const changesSummary = ref<Record<number, GatewayChangesSummary>>({})
  const changesLoading = new Set<number>()

  async function hydrateChanges(items: GatewayTimelineItem[]): Promise<void> {
    const seqs: number[] = []
    for (const item of items) {
      if (item.kind !== 'changes' || typeof item.seq !== 'number') continue
      const seq = item.seq
      if (changesSummary.value[seq] || changesLoading.has(seq)) continue
      changesLoading.add(seq)
      seqs.push(seq)
    }
    // 一次最多并发 3 个，长会话里多轮改动摘要不用排长队串行等。
    let index = 0
    const worker = async (): Promise<void> => {
      while (index < seqs.length) {
        const seq = seqs[index]
        index += 1
        if (seq === undefined) continue
        try {
          const summary = await getGatewayChanges(sessionId.value, seq)
          changesSummary.value = { ...changesSummary.value, [seq]: summary }
        } catch {
          // 单轮改动拉不到不影响聊天。
        } finally {
          changesLoading.delete(seq)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, seqs.length) }, () => worker()))
  }

  /** 某条消息前的执行摘要对应的文件改动；没有改动时返回 null。 */
  function changesForRun(index: number): GatewayChangesSummary | null {
    // 改动清单挂在轮次开头的执行面板上，但展示在回复末尾（时间戳上面）；
    // 从当前消息往前找本轮面板，找到用户消息就说明这条不属于任何一轮内容。
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      const seq = options.panelChangesSeqAt(cursor)
      if (seq !== undefined) return changesSummary.value[seq] ?? null
      if (messages.value[cursor]?.role === 'user') return null
    }
    return null
  }

  return { changesSummary, hydrateChanges, changesForRun }
}
