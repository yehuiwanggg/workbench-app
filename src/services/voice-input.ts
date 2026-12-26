/**
 * 语音输入：App 端用 uni.getRecorderManager 录音（aac），再用 plus.io 读成 base64。
 * 转写由桌面桥转成 WAV 后调用 DSH speechToText；H5/鸿蒙等环境直接提示不可用。
 */

export const VOICE_AUDIO_FORMAT = 'aac'
const MAX_RECORD_MS = 60_000
const STOP_TIMEOUT_MS = 3_000

interface RecorderStopResult {
  tempFilePath?: string
  fileSize?: number
  duration?: number
}

interface RecorderError {
  errMsg?: string
}

interface RecorderManagerLike {
  onStart(callback: () => void): void
  onStop(callback: (result: RecorderStopResult) => void): void
  onError(callback: (error: RecorderError) => void): void
  start(options: Record<string, unknown>): void
  stop(): void
}

interface UniWithRecorder {
  getRecorderManager?: () => RecorderManagerLike
}

let recorder: RecorderManagerLike | null = null
let started = false
let activeStop: ((result: RecorderStopResult) => void) | null = null
let activeError: ((error: RecorderError) => void) | null = null
let stopTimer: ReturnType<typeof setTimeout> | null = null
let idleHandlers: {
  onStop?: (result: RecorderStopResult) => void
  onError?: (error: RecorderError) => void
} = {}

/** 录音由系统自动结束（到达时长上限）或出错时通知页面，避免页面状态卡住。 */
export function setVoiceIdleHandlers(handlers: {
  onStop?: (result: RecorderStopResult) => void
  onError?: (error: RecorderError) => void
}): void {
  idleHandlers = handlers
}

function clearStopTimer(): void {
  if (stopTimer !== null) {
    clearTimeout(stopTimer)
    stopTimer = null
  }
}

export function voiceInputAvailable(): boolean {
  // #ifdef APP-PLUS
  return typeof uni !== 'undefined' && typeof (uni as unknown as UniWithRecorder).getRecorderManager === 'function'
  // #endif
  // #ifndef APP-PLUS
  return false
  // #endif
}

function ensureRecorder(): RecorderManagerLike | null {
  if (recorder !== null) return recorder
  const api = uni as unknown as UniWithRecorder
  if (typeof api.getRecorderManager !== 'function') return null
  recorder = api.getRecorderManager()
  recorder.onStart(() => {
    started = true
  })
  recorder.onStop((result) => {
    started = false
    const resolve = activeStop
    activeStop = null
    activeError = null
    clearStopTimer()
    if (resolve) {
      resolve(result)
      return
    }
    idleHandlers.onStop?.(result)
  })
  recorder.onError((error) => {
    started = false
    const reject = activeError
    activeStop = null
    activeError = null
    clearStopTimer()
    if (reject) {
      reject(error)
      return
    }
    idleHandlers.onError?.(error)
  })
  return recorder
}

export function startVoiceRecording(): boolean {
  const manager = ensureRecorder()
  if (manager === null) return false
  if (started) return true
  try {
    manager.start({
      duration: MAX_RECORD_MS,
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 48000,
      format: VOICE_AUDIO_FORMAT,
    })
    return true
  } catch {
    return false
  }
}

export function stopVoiceRecording(): Promise<{ tempFilePath: string; duration: number }> {
  const manager = ensureRecorder()
  if (manager === null) return Promise.reject(new Error('当前环境不支持录音'))
  return new Promise((resolve, reject) => {
    clearStopTimer()
    let settled = false
    const finish = (action: () => void) => {
      if (settled) return
      settled = true
      clearStopTimer()
      activeStop = null
      activeError = null
      action()
    }
    activeStop = (result) => {
      finish(() => {
        const path = typeof result.tempFilePath === 'string' ? result.tempFilePath : ''
        if (path === '') {
          reject(new Error('没有拿到录音文件'))
          return
        }
        resolve({ tempFilePath: path, duration: Number(result.duration) || 0 })
      })
    }
    activeError = (error) => finish(() => reject(new Error(error.errMsg || '录音失败')))
    stopTimer = setTimeout(() => finish(() => reject(new Error('录音结束超时，请重试'))), STOP_TIMEOUT_MS)
    try {
      manager.stop()
    } catch {
      finish(() => reject(new Error('停止录音失败')))
    }
  })
}

export function cancelVoiceRecording(): void {
  clearStopTimer()
  activeStop = null
  activeError = null
  started = false
  try {
    recorder?.stop()
  } catch {
    // 忽略
  }
}

/** 把录好的音频读成 base64（App 端走 plus.io.FileReader）。 */
export function readRecordedAudioBase64(path: string): Promise<string> {
  // #ifdef APP-PLUS
  return new Promise((resolve, reject) => {
    const plusApi = (globalThis as { plus?: { io?: any } }).plus
    if (!plusApi?.io) {
      reject(new Error('无法读取录音文件'))
      return
    }
    plusApi.io.resolveLocalFileSystemURL(path, (entry: any) => {
      entry.file((file: any) => {
        const reader = new plusApi.io.FileReader()
        reader.onloadend = (event: { target?: { result?: string } }) => {
          const dataUrl = String(event?.target?.result ?? '')
          const comma = dataUrl.indexOf(',')
          if (comma < 0) {
            reject(new Error('录音读取失败'))
            return
          }
          resolve(dataUrl.slice(comma + 1))
        }
        reader.onerror = () => reject(new Error('录音读取失败'))
        reader.readAsDataURL(file)
      }, () => reject(new Error('无法读取录音文件')))
    }, () => reject(new Error('无法读取录音文件')))
  })
  // #endif
  // #ifndef APP-PLUS
  return Promise.reject(new Error('请在手机 App 内使用语音输入'))
  // #endif
}
