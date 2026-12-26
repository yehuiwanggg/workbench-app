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
})
