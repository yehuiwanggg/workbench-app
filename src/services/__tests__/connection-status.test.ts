import { describe, expect, it, vi } from 'vitest'
import { probeWithRetry } from '@/services/connection-status'
import type { WorkbenchConnection } from '@/services/workbench-connection'

const online: WorkbenchConnection = { online: true, id: 'wb', name: '本机', error: '' }
const offline: WorkbenchConnection = { online: false, id: 'wb', name: '本机', error: '超时' }

describe('在线探测', () => {
  it('第一次成功就返回，不重复请求', async () => {
    const probe = vi.fn(async () => online)
    await expect(probeWithRetry(probe, 0)).resolves.toEqual(online)
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('单次失败会再确认一次，第二次成功仍算在线', async () => {
    const probe = vi.fn()
      .mockResolvedValueOnce(offline)
      .mockResolvedValueOnce(online)
    await expect(probeWithRetry(probe, 0)).resolves.toEqual(online)
    expect(probe).toHaveBeenCalledTimes(2)
  })

  it('连续两次失败才判离线', async () => {
    const probe = vi.fn(async () => offline)
    await expect(probeWithRetry(probe, 0)).resolves.toEqual(offline)
    expect(probe).toHaveBeenCalledTimes(2)
  })
})