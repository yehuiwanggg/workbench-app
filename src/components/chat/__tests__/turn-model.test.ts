import { describe, expect, it } from 'vitest'
import {
  buildRunPanels,
  mergeSteps,
  splitTurns,
  stepsFromItems,
  summaryLine,
  type ChatTimelineItem,
  type RunStepView,
} from '@/components/chat/turn-model'

const items: ChatTimelineItem[] = [
  { key: 'u1', role: 'user', text: '改一下', seq: 1 },
  { key: 'reason-a', role: 'assistant', text: '', seq: 2, reasoning: '先看代码\n\n再改' },
  { key: 'tool-c1', role: 'tool', text: '完成 read', seq: 3, toolLabel: '读取文件', toolMeta: 'src/a.ts', toolStatus: 'ok' },
  { key: 'a1', role: 'assistant', text: '改好了', seq: 4 },
  { key: 'u2', role: 'user', text: '谢谢', seq: 5 },
  { key: 'a2', role: 'assistant', text: '不客气', seq: 6 },
]

describe('按轮次聚合执行过程', () => {
  it('一条用户消息开启一轮，工具和思考归到同一轮', () => {
    const turns = splitTurns(items)
    expect(turns).toHaveLength(2)
    expect(turns[0]).toMatchObject({ start: 0, end: 4, panelIndex: 1, anchorSeq: 2 })
    expect(turns[1]).toMatchObject({ start: 4, end: 6, panelIndex: 5, anchorSeq: 6 })
  })

  it('思考只取一行摘要，工具行带展示名和参数', () => {
    const steps = stepsFromItems(items.slice(0, 4))
    expect(steps[0]).toMatchObject({ kind: 'reasoning', label: '思考', summary: '先看代码' })
    expect(steps[0].detail).toContain('再改')
    expect(steps[1]).toMatchObject({ kind: 'tool', label: '读取文件', summary: 'src/a.ts' })
  })

  it('摘要会压缩 Markdown 记号和长文本', () => {
    expect(summaryLine('**重点**：先跑测试')).toBe('重点：先跑测试')
    expect(summaryLine('')).toBe('')
    expect(summaryLine('x'.repeat(200))).toHaveLength(96)
  })
})

describe('执行摘要面板', () => {
  const durations = { 2: 65_000 }

  it('已完成的轮次显示用时和步骤，简单回复不生成面板', () => {
    const panels = buildRunPanels({
      items,
      durations,
      live: { active: false, running: false, startedAt: null, toolSteps: [], reasoning: '' },
    })
    expect(panels[1]).toMatchObject({ running: false, durationMs: 65_000 })
    expect(panels[1].steps).toHaveLength(2)
    // 第二轮只有一句回答、没有步骤也没有用时，不铺面板。
    expect(panels[5]).toBeUndefined()
  })

  it('运行中的最后一条轮次用实时步骤和计时', () => {
    const panels = buildRunPanels({
      items: items.slice(0, 1),
      durations: {},
      live: {
        active: true,
        running: true,
        startedAt: 1_000,
        toolSteps: [
          { key: 'tool-c9', kind: 'tool', label: '运行命令', summary: 'npm test', status: 'running' },
        ],
        reasoning: '正在分析',
      },
    })
    // 只有 user 消息时，面板挂在列表末尾。
    expect(panels[1]).toBeDefined()
    expect(panels[1].running).toBe(true)
    expect(panels[1].durationMs).toBeNull()
    expect(panels[1].steps.map((step) => step.kind)).toEqual(['tool', 'reasoning'])
  })

  it('时间线还空但会话在跑时，也给出运行中的面板', () => {
    const panels = buildRunPanels({
      items: [],
      durations: {},
      live: {
        active: true,
        running: true,
        startedAt: 1_000,
        toolSteps: [],
        reasoning: '',
      },
    })
    expect(panels[0]).toMatchObject({ running: true, steps: [] })
  })

  it('消息里的工具行和实时步骤按 key 去重', () => {
    const base: RunStepView[] = [
      { key: 'tool-c1', kind: 'tool', label: '读取文件', summary: 'a.ts', status: 'running' },
    ]
    const extra: RunStepView[] = [
      { key: 'tool-c1', kind: 'tool', label: '读取文件', summary: 'a.ts', status: 'ok' },
      { key: 'tool-c2', kind: 'tool', label: '运行命令', summary: 'npm test', status: 'running' },
    ]
    const merged = mergeSteps(base, extra)
    expect(merged).toHaveLength(2)
    expect(merged[0].status).toBe('ok')
  })
})