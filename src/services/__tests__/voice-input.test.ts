import { beforeEach, describe, expect, it, vi } from 'vitest'

let callbacks: { start?: () => void; stop?: (result: Record<string, unknown>) => void; error?: (error: Record<string, unknown>) => void } = {}
let manager: {
  onStart: ReturnType<typeof vi.fn>
  onStop: ReturnType<typeof vi.fn>
  onError: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
} | null = null

beforeEach(() => {
  vi.resetModules()
  callbacks = {}
  manager = {
    onStart: vi.fn((cb: () => void) => { callbacks.start = cb }),
    onStop: vi.fn((cb: (result: Record<string, unknown>) => void) => { callbacks.stop = cb }),
    onError: vi.fn((cb: (error: Record<string, unknown>) => void) => { callbacks.error = cb }),
    start: vi.fn(),
    stop: vi.fn(() => callbacks.stop?.({ tempFilePath: '/tmp/voice.aac', duration: 1200 })),
  }
  vi.stubGlobal('uni', { getRecorderManager: () => manager })
})

describe('voice-input', () => {
  it('开始录音使用 aac/16k 单声道，停止后返回文件路径与时长', async () => {
    const voice = await import('@/services/voice-input')
    expect(voice.voiceInputAvailable()).toBe(true)
    expect(voice.startVoiceRecording()).toBe(true)
    expect(manager?.start).toHaveBeenCalledWith(expect.objectContaining({
      format: 'aac',
      sampleRate: 16000,
      numberOfChannels: 1,
      duration: 60000,
    }))
    const result = await voice.stopVoiceRecording()
    expect(result).toEqual({ tempFilePath: '/tmp/voice.aac', duration: 1200 })
  })

  it('没有 plus 运行时读取录音给出可读错误', async () => {
    const voice = await import('@/services/voice-input')
    await expect(voice.readRecordedAudioBase64('/tmp/voice.aac')).rejects.toThrow('无法读取录音文件')
  })

  it('停止录音收不到回调时超时报错，不会一直停在识别中', async () => {
    vi.useFakeTimers()
    try {
      manager!.stop.mockImplementation(() => {})
      const voice = await import('@/services/voice-input')
      expect(voice.startVoiceRecording()).toBe(true)
      const promise = voice.stopVoiceRecording()
      const assertion = expect(promise).rejects.toThrow('录音结束超时，请重试')
      await vi.advanceTimersByTimeAsync(3000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('录音自动结束或出错时通知页面', async () => {
    const voice = await import('@/services/voice-input')
    const stopped = vi.fn()
    const failed = vi.fn()
    voice.setVoiceIdleHandlers({ onStop: stopped, onError: failed })
    expect(voice.startVoiceRecording()).toBe(true)
    callbacks.stop?.({ tempFilePath: '/tmp/voice.aac', duration: 1200 })
    expect(stopped).toHaveBeenCalledWith({ tempFilePath: '/tmp/voice.aac', duration: 1200 })
    callbacks.error?.({ errMsg: '用户拒绝录音权限' })
    expect(failed).toHaveBeenCalledWith({ errMsg: '用户拒绝录音权限' })
  })
})
