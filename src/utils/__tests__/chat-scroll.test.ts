import { describe, expect, it } from 'vitest'
import {
  accumulateUpwardScroll,
  FOLLOW_RELEASE_THRESHOLD,
  shouldReleaseFollow,
} from '@/utils/chat-scroll'

describe('聊天滚动跟随', () => {
  it('连续慢速上滑会累计到停止贴底的阈值', () => {
    // 每次回调只有 4px，单独一次都低于阈值，累计三次必须能触发。
    let distance = 0
    for (let index = 0; index < 3; index += 1) distance = accumulateUpwardScroll(distance, -4)
    expect(distance).toBe(12)
    expect(shouldReleaseFollow(distance)).toBe(true)
  })

  it('没到阈值前继续跟随', () => {
    let distance = 0
    distance = accumulateUpwardScroll(distance, -5)
    expect(shouldReleaseFollow(distance)).toBe(false)
    expect(FOLLOW_RELEASE_THRESHOLD).toBeGreaterThan(5)
  })

  it('往下滚或抖动会清零累计', () => {
    let distance = accumulateUpwardScroll(0, -9)
    distance = accumulateUpwardScroll(distance, 3)
    expect(distance).toBe(0)
    distance = accumulateUpwardScroll(distance, -9)
    expect(shouldReleaseFollow(distance)).toBe(false)
  })

  it('一次大幅上滑立即停止贴底', () => {
    expect(shouldReleaseFollow(accumulateUpwardScroll(0, -120))).toBe(true)
  })
})