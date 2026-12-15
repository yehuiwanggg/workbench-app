/**
 * 会话里「执行过程」的投影模型。
 *
 * 时间线消息本身是平的（user / assistant / tool / note），桌面端把一轮里的
 * 思考、工具调用收进一条折叠摘要；这里把这些条目按轮次聚合成步骤列表，
 * 让渲染层只关心「本轮怎么折叠、步骤怎么显示」，不再把工具卡铺进正文。
 */

import type { GatewayImageRef } from '@/api/gateway'

export interface ChatTimelineItem {
  key: string
  role: 'user' | 'assistant' | 'note' | 'tool' | 'error'
  text: string
  seq?: number
  /** 事件时间（epoch ms）；聊天记录的时间分隔用它。 */
  time?: number
  /** 本轮失败/中止的错误码（QUOTA、AUTH、INTERRUPTED 等）。 */
  code?: string
  /** 本地乐观消息还在上传附件：图片上盖一层加载提示，等服务端回显后消失。 */
  pending?: boolean
  reasoning?: string
  /** note 步骤在运行面板里的标签和状态；审批默认「审批」，模型重试为「重试 n/max」。 */
  noteLabel?: string
  noteStatus?: RunStepStatus
  /** 工具行的展示名，例如「读取文件」「运行命令」。 */
  toolLabel?: string
  /** 工具行的单行参数摘要，例如命令或文件路径。 */
  toolMeta?: string
  toolStatus?: 'running' | 'ok' | 'error'
  /** 这一轮 workspace/changes 事件的 seq，用来拉文件改动清单。 */
  changesSeq?: number
  /** 工具调用的完整参数和结果正文，步骤展开时用。 */
  toolCommand?: string
  toolResult?: string
  /** 消息/工具结果里的持久图片引用。 */
  imageRefs?: GatewayImageRef[]
}

export type RunStepKind = 'reasoning' | 'tool' | 'note'
export type RunStepStatus = 'running' | 'ok' | 'error'

export interface RunStepView {
  key: string
  kind: RunStepKind
  label: string
  summary: string
  /** 只有思考步骤带全文；点开单条再看，不整段铺开。 */
  detail?: string
  /** 工具调用的参数原文；展开时显示。 */
  command?: string
  /** 工具结果里的持久图片引用。 */
  imageRefs?: GatewayImageRef[]
  status: RunStepStatus
}

/** 一轮的执行摘要：运行中显示状态和计时，结束后显示用时。 */
export interface RunPanelView {
  running: boolean
  startedAt: number | null
  durationMs: number | null
  steps: RunStepView[]
  /** 这一轮的文件改动事件 seq；没有改动的轮次不设。 */
  changesSeq?: number
}

export interface TurnRange {
  /** 轮次起始下标（user 消息本身，或没有 user 时的第一条内容）。 */
  start: number
  /** 轮次结束下标（不含）。 */
  end: number
  /** 执行摘要挂在哪条消息之前：有 user 时是 user 后一条，否则就是起点。 */
  panelIndex: number
  /** 第一个带 seq 的 assistant，用来查这一轮的完成用时。 */
  anchorSeq?: number
}

/** 去掉 Markdown 记号，取第一行有内容的文本做折叠摘要。 */
export function summaryLine(value: string, max = 96): string {
  const line = value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((item) =>
      item
        .replace(/\*\*/g, '')
        .replace(/^[\s>*#`-]+/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .find((item) => item !== '')
  if (!line) return ''
  // 长路径/命令一行放不下时截断，条形图里不换行。
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/**
 * 按 user 消息切轮：一条 user 消息开启一轮，后面所有 assistant/tool/note
 * 都属于这一轮，直到下一条 user 消息。
 */
export function splitTurns(items: ChatTimelineItem[]): TurnRange[] {
  const turns: TurnRange[] = []
  let index = 0
  while (index < items.length) {
    const start = index
    const hasUser = items[start].role === 'user'
    let end = start + 1
    while (end < items.length && items[end].role !== 'user') end += 1
    const contentStart = hasUser ? start + 1 : start
    let anchorSeq: number | undefined
    for (let cursor = contentStart; cursor < end; cursor += 1) {
      const item = items[cursor]
      if (item.role === 'assistant' && typeof item.seq === 'number') {
        anchorSeq = item.seq
        break
      }
    }
    turns.push({ start, end, panelIndex: contentStart, ...(anchorSeq !== undefined ? { anchorSeq } : {}) })
    index = end
  }
  return turns
}

/** 一轮里的思考/工具/提示，按时间线顺序展开成步骤。 */
export function stepsFromItems(items: ChatTimelineItem[]): RunStepView[] {
  const steps: RunStepView[] = []
  for (const item of items) {
    if (item.role === 'assistant' && item.reasoning && item.reasoning.trim() !== '') {
      steps.push({
        key: `reasoning-${item.key}`,
        kind: 'reasoning',
        label: '思考',
        summary: summaryLine(item.reasoning),
        detail: item.reasoning,
        status: 'ok',
      })
      continue
    }
    if (item.role === 'tool') {
      steps.push({
        key: item.key,
        kind: 'tool',
        label: item.toolLabel || '工具调用',
        summary: item.toolMeta || summaryLine(item.text, 64),
        ...(item.toolCommand ? { command: item.toolCommand } : {}),
        ...(item.toolResult ? { detail: item.toolResult } : {}),
        ...(item.imageRefs && item.imageRefs.length > 0 ? { imageRefs: item.imageRefs } : {}),
        status: item.toolStatus ?? 'ok',
      })
      continue
    }
    if (item.role === 'note' && item.text.trim() !== '') {
      steps.push({
        key: item.key,
        kind: 'note',
        label: item.noteLabel ?? '审批',
        summary: summaryLine(item.text, 64),
        status: item.noteStatus ?? 'ok',
      })
    }
  }
  return steps
}

export interface LiveRunInput {
  active: boolean
  running: boolean
  startedAt: number | null
  /** 实时工具步骤（来自 follow 事件）；和消息里的工具行按 key 合并去重。 */
  toolSteps: RunStepView[]
  reasoning: string
}

export interface RunPanelsInput {
  items: ChatTimelineItem[]
  /** anchorSeq → 用时毫秒。 */
  durations: Record<number, number>
  live: LiveRunInput
}

/**
 * 生成「每条消息之前要不要渲染执行摘要」的映射。
 * 只有带步骤或用时的轮次才生成面板，简单的一问一答保持干净。
 * 运行中的最后一条轮次用实时数据（工具状态、思考中、计时），并额外渲染在列表末尾。
 */
export function buildRunPanels(input: RunPanelsInput): Record<number, RunPanelView> {
  const { items, durations, live } = input
  const turns = splitTurns(items)
  const panels: Record<number, RunPanelView> = {}
  if (turns.length === 0) {
    // 刚打开一个正在执行、但时间线还是空的会话：没有轮次也要显示运行状态。
    if (!live.active) return panels
    const steps = upgradeLiveSteps([], live)
    if (steps.length > 0 || live.running) {
      panels[0] = { running: live.running, startedAt: live.startedAt, durationMs: null, steps }
    }
    return panels
  }
  turns.forEach((turn, turnIndex) => {
    const turnItems = items.slice(turn.start, turn.end)
    const steps = stepsFromItems(turnItems)
    const changesSeq = turnItems.reduce<number | undefined>((found, item) => item.changesSeq ?? found, undefined)
    const isLive = live.active && turnIndex === turns.length - 1
    if (isLive) {
      const merged = upgradeLiveSteps(steps, live)
      const duration = turn.anchorSeq !== undefined ? durations[turn.anchorSeq] ?? null : null
      // 刚发出、还没产生任何步骤时不显示空面板，等第一条思考/工具出现再出现。
      if (merged.length === 0 && !live.running) return
      panels[turn.panelIndex] = {
        running: live.running,
        startedAt: live.startedAt,
        durationMs: live.running ? null : duration,
        steps: merged,
        ...(changesSeq !== undefined ? { changesSeq } : {}),
      }
      return
    }
    const duration = turn.anchorSeq !== undefined ? durations[turn.anchorSeq] ?? null : null
    if (steps.length === 0 && duration === null) return
    panels[turn.panelIndex] = { running: false, startedAt: null, durationMs: duration, steps, ...(changesSeq !== undefined ? { changesSeq } : {}) }
  })
  return panels
}

/** 合并消息里的步骤和实时步骤，并把正在增长的思考作为最后一条加进去。 */
function upgradeLiveSteps(steps: RunStepView[], live: LiveRunInput): RunStepView[] {
  const merged = mergeSteps(steps, live.toolSteps)
  if (live.reasoning.trim() !== '') {
    merged.push({
      key: 'live-reasoning',
      kind: 'reasoning',
      label: '思考',
      summary: summaryLine(live.reasoning) || '思考中',
      detail: live.reasoning,
      status: live.running ? 'running' : 'ok',
    })
  }
  return merged
}

/**
 * 消息里的工具行和 follow 的实时工具步骤是同一次调用：
 * 以消息里的（已带结果状态）为准，实时里多出来的（刚开始、还没进时间线）补在后面。
 */
export function mergeSteps(base: RunStepView[], extra: RunStepView[]): RunStepView[] {
  if (extra.length === 0) return base
  const merged = base.slice()
  const byKey = new Map(merged.map((step, index) => [step.key, index]))
  for (const step of extra) {
    const existing = byKey.get(step.key)
    if (existing !== undefined) {
      const current = merged[existing]
      merged[existing] = {
        ...current,
        status: current.status === 'running' && step.status !== 'running' ? step.status : current.status,
        summary: current.summary || step.summary,
      }
      continue
    }
    byKey.set(step.key, merged.length)
    merged.push(step)
  }
  return merged
}