import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/gateway', () => ({
  getGatewayChanges: vi.fn(),
}))

import { getGatewayChanges } from '@/api/gateway'
import { useSessionChanges } from '../useSessionChanges'

const readChanges = vi.mocked(getGatewayChanges)

beforeEach(() => {
  readChanges.mockReset()
})

describe('useSessionChanges', () => {
  it('hydrateChanges 按 seq 去重拉取并缓存结果', async () => {
    readChanges.mockResolvedValue({
      ok: true,
      sessionId: 's1',
      seq: 5,
      turn: 1,
      cwd: 'D:/a',
      total: 1,
      added: 2,
      deleted: 1,
      files: [],
    })
    const changes = useSessionChanges({
      sessionId: ref('s1'),
      messages: ref([{ role: 'user' }, { role: 'assistant' }, { role: 'assistant' }]),
      panelChangesSeqAt: (index) => (index === 1 ? 5 : undefined),
    })
    await changes.hydrateChanges([
      { kind: 'changes', type: 'workspace/changes', text: '', seq: 5 },
      { kind: 'changes', type: 'workspace/changes', text: '', seq: 5 },
    ])
    expect(readChanges).toHaveBeenCalledTimes(1)
    expect(readChanges).toHaveBeenCalledWith('s1', 5)
    expect(changes.changesForRun(2)?.seq).toBe(5)
    expect(changes.changesForRun(0)).toBeNull()
  })

  it('拉取失败不影响后续重试，返回 null 而不是抛错', async () => {
    readChanges.mockRejectedValue(new Error('network'))
    const changes = useSessionChanges({
      sessionId: ref('s1'),
      messages: ref([{ role: 'assistant' }]),
      panelChangesSeqAt: (index) => (index === 0 ? 9 : undefined),
    })
    await expect(changes.hydrateChanges([
      { kind: 'changes', type: 'workspace/changes', text: '', seq: 9 },
    ])).resolves.toBeUndefined()
    expect(changes.changesForRun(0)).toBeNull()
  })
})
