import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = new Map<string, unknown>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
  })
})

describe('工作台备注名', () => {
  it('没有备注时退回机器名', async () => {
    const { workbenchLabel } = await import('../workbench-alias')
    expect(workbenchLabel('wb-1', 'DESKTOP-8A29RCM')).toBe('DESKTOP-8A29RCM')
  })

  it('按工作台 id 分别保存，互不影响', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias, workbenchLabel } = await import('../workbench-alias')
    setWorkbenchAlias('wb-1', '  我的台式机  ')
    setWorkbenchAlias('wb-2', '家里 MacBook')

    expect(getWorkbenchAlias('wb-1')).toBe('我的台式机')
    expect(workbenchLabel('wb-1', 'DESKTOP-8A29RCM')).toBe('我的台式机')
    expect(workbenchLabel('wb-2', 'MAC')).toBe('家里 MacBook')
    expect(workbenchLabel('wb-3', 'OTHER')).toBe('OTHER')
  })

  it('清空备注后恢复机器名，并限制最长 24 字', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias('wb-1', '临时名字')
    setWorkbenchAlias('wb-1', '   ')
    expect(getWorkbenchAlias('wb-1')).toBe('')

    setWorkbenchAlias('wb-1', '一'.repeat(40))
    expect(getWorkbenchAlias('wb-1')).toHaveLength(24)
  })

  it('空 id 不写入任何记录', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias('', '无效')
    expect(getWorkbenchAlias('')).toBe('')
    expect(storage.size).toBe(0)
  })
})