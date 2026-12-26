import { computed, ref, type Ref } from 'vue'
import type { GatewayTimelineItem } from '@/api/gateway'
import type { GatewayAssistantStreamFrame } from '@/api/gateway-follow'
import type { ExecutionStep } from '@/components/chat/execution-types'
import type { RunStepView } from '@/components/chat/turn-model'
import { executionStepOf } from '@/components/chat/timeline-items'
import { eventTime } from '@/components/chat/turn-timing'

export interface CompletedRun {
  durationMs: number
}

interface SessionExecutionOptions {
  running: Ref<boolean>
  /** 流结束后等时间线写入最终消息，再拉一次完整时间线。 */
  refresh: (force?: boolean) => Promise<unknown>
  /** 有新输出时请求时间线贴底（节流在时间线组件里做）。 */
  scheduleFollow: () => void
  /** 本轮第一条 assistant 的 seq：执行面板按它挂「已完成，用时」，和历史轮次保持同一把钥匙。 */
  turnAnchorSeq: () => number | undefined
}

/**
 * 会话执行态的实时部分：流式正文/思考、工具步骤、完成用时。
 * 只负责单轮的增量与收尾，时间线合并/拉取仍由页面调度。
 */
export function useSessionExecution(options: SessionExecutionOptions) {
  const { running } = options
  const liveAssistant = ref('')
  const liveReasoning = ref('')
  const liveStreaming = ref(false)
  const liveFlushing = ref(false)
  const execSteps = ref<ExecutionStep[]>([])
  const execStartedAt = ref<number | null>(null)
  // 一轮结束后把用时挂到该轮第一条 assistant 消息的 seq 上，滚动/轮询刷新后仍保留「已完成」。
  const completedRuns = ref<Record<number, CompletedRun>>({})
  const execAnchorSeq = ref<number | null>(null)
  let liveFlushTimer: ReturnType<typeof setTimeout> | null = null

  function clearLiveTimer(): void {
    if (liveFlushTimer !== null) {
      clearTimeout(liveFlushTimer)
      liveFlushTimer = null
    }
  }

  function clearLiveMessage(): void {
    clearLiveTimer()
    liveAssistant.value = ''
    liveReasoning.value = ''
    liveStreaming.value = false
    liveFlushing.value = false
  }

  function handleAssistantStream(frame: GatewayAssistantStreamFrame): void {
    if (frame.type === 'start') {
      clearLiveTimer()
      liveAssistant.value = ''
      liveReasoning.value = ''
      liveStreaming.value = true
      liveFlushing.value = false
      running.value = true
      return
    }
    if (frame.type === 'chunk') {
      const chunk = frame.chunk
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
        liveAssistant.value += chunk.text
        liveStreaming.value = true
        options.scheduleFollow()
      } else if (chunk?.type === 'reasoning-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
        liveReasoning.value += chunk.text
        liveStreaming.value = true
        options.scheduleFollow()
      }
      return
    }
    if (frame.type === 'end') {
      liveStreaming.value = false
      if (liveAssistant.value === '' && liveReasoning.value === '') return
      // 流结束后 DSH 才把 assistant 消息写进时间线；留一小段重叠窗口，
      // 等 refresh 拿到最终消息再撤掉临时气泡，避免正文/思考闪一下就消失。
      liveFlushing.value = true
      clearLiveTimer()
      liveFlushTimer = setTimeout(() => {
        liveFlushTimer = null
        clearLiveMessage()
        void options.refresh(true)
      }, 800)
    }
  }

  function beginExecution(at?: number): void {
    execStartedAt.value = eventTime(at)
    execAnchorSeq.value = null
    running.value = true
  }

  function finishExecution(at?: number): void {
    const startedAt = execStartedAt.value
    if (startedAt !== null) {
      const durationMs = Math.max(0, eventTime(at) - startedAt)
      const anchorSeq = execAnchorSeq.value ?? options.turnAnchorSeq()
      if (anchorSeq !== undefined) {
        completedRuns.value = {
          ...completedRuns.value,
          [anchorSeq]: { durationMs },
        }
      }
    }
    running.value = false
    execStartedAt.value = null
    execAnchorSeq.value = null
    execSteps.value = []
  }

  function trackExecutionStep(item: GatewayTimelineItem): void {
    const key = item.callId || `tool-${item.seq ?? execSteps.value.length}`
    const detail = executionStepOf(item)
    const existing = execSteps.value.find((step) => step.key === key)
    const status: ExecutionStep['status'] = item.status === 'error'
      ? 'error'
      : item.status === 'ok'
        ? 'ok'
        : 'running'
    if (existing) {
      existing.label = detail.label
      // tool/result 往往不带 arguments，不能把 tool/call 已经展示的命令/路径清空。
      if (detail.meta) existing.meta = detail.meta
      existing.status = status
      return
    }
    // tool/result 可能与 tool/call 断线错过；没有起始步骤时补一条完结记录。
    execSteps.value.push({ key, ...detail, status })
    if (execSteps.value.length > 12) execSteps.value.splice(0, execSteps.value.length - 12)
  }

  /** 与消息里的工具行共用 key，合并实时步骤时不会重复。 */
  const liveToolSteps = computed<RunStepView[]>(() =>
    execSteps.value.map((step) => ({
      key: step.key.startsWith('tool-') ? step.key : `tool-${step.key}`,
      kind: 'tool' as const,
      label: step.label,
      summary: step.meta ?? '',
      status: step.status,
    })),
  )

  /** 完成用时按「该轮第一条 assistant 的 seq」索引，历史轮次和刚跑完的轮次共用。 */
  const completedDurations = computed<Record<number, number>>(() => {
    const durations: Record<number, number> = {}
    for (const [seq, run] of Object.entries(completedRuns.value)) durations[Number(seq)] = run.durationMs
    return durations
  })

  return {
    liveAssistant,
    liveReasoning,
    liveStreaming,
    liveFlushing,
    execSteps,
    execStartedAt,
    completedRuns,
    execAnchorSeq,
    clearLiveMessage,
    handleAssistantStream,
    beginExecution,
    finishExecution,
    trackExecutionStep,
    liveToolSteps,
    completedDurations,
  }
}
