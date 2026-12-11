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
    expect(workbenchLabel('wb-1', 'DESKTOP-EXAMPLE')).toBe('DESKTOP-EXAMPLE')
  })

  it('按工作台 id 分别保存，互不影响', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias, workbenchLabel } = await import('../workbench-alias')
    setWorkbenchAlias(['wb-1'], '  我的台式机  ')
    setWorkbenchAlias(['wb-2'], '家里 MacBook')

    expect(getWorkbenchAlias(['wb-1'])).toBe('我的台式机')
    expect(workbenchLabel('wb-1', 'DESKTOP-EXAMPLE')).toBe('我的台式机')
    expect(workbenchLabel('wb-2', 'MAC')).toBe('家里 MacBook')
    expect(workbenchLabel('wb-3', 'OTHER')).toBe('OTHER')
  })

  it('服务端 id 和主机名共用一条备注，任一标识都能读到', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias, workbenchLabel } = await import('../workbench-alias')
    setWorkbenchAlias(['wb-1', 'DESKTOP-EXAMPLE'], '开发机')

    // 工作台页拿到的是服务端 id，会话/项目页拿到的是网关主机名，两边要显示同一个备注。
    expect(getWorkbenchAlias(['wb-1'])).toBe('开发机')
    expect(getWorkbenchAlias(['DESKTOP-EXAMPLE'])).toBe('开发机')
    expect(workbenchLabel('DESKTOP-EXAMPLE', 'DESKTOP-EXAMPLE')).toBe('开发机')
  })

  it('会话页只有主机名时，用配对 id 也能读到备注', async () => {
    const { workbenchLabel, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias(['wb-1'], '开发机')

    // 网关 /health 只给主机名，但配对记录里有服务端 id，两边要显示同一条备注。
    expect(workbenchLabel('DESKTOP-EXAMPLE', 'DESKTOP-EXAMPLE', 'wb-1')).toBe('开发机')
    expect(workbenchLabel('OTHER', 'OTHER', 'wb-9')).toBe('OTHER')
  })

  it('清空备注后恢复机器名，并限制最长 24 字', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias(['wb-1'], '临时名字')
    setWorkbenchAlias(['wb-1'], '   ')
    expect(getWorkbenchAlias(['wb-1'])).toBe('')

    setWorkbenchAlias(['wb-1'], '一'.repeat(40))
    expect(getWorkbenchAlias(['wb-1'])).toHaveLength(24)
  })

  it('清空时把两个标识的记录一起删掉', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias(['wb-1', 'DESKTOP-EXAMPLE'], '开发机')
    setWorkbenchAlias(['wb-1', 'DESKTOP-EXAMPLE'], '')

    expect(getWorkbenchAlias(['wb-1'])).toBe('')
    expect(getWorkbenchAlias(['DESKTOP-EXAMPLE'])).toBe('')
    expect(storage.size).toBe(1)
  })

  it('空标识不写入任何记录', async () => {
    const { getWorkbenchAlias, setWorkbenchAlias } = await import('../workbench-alias')
    setWorkbenchAlias(['', '  '], '无效')
    expect(getWorkbenchAlias([''])).toBe('')
    expect(storage.size).toBe(0)
  })
})