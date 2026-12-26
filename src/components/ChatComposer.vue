<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import SlashCommandPanel from './SlashCommandPanel.vue'
import { chooseAttachments, chooseCameraPhoto, chooseImages, MAX_ATTACHMENTS, releaseAttachment, type PickedAttachment } from '@/services/attachment-picker'
import { clearDraft, readDraft, saveDraft, type ComposerDraft, type DraftAttachment } from '@/utils/draft-cache'
import { commandDraft, FALLBACK_SLASH_COMMANDS, filterSlashCommands, slashQuery } from '@/utils/slash-commands'
import {
  MAX_QUICK_PHRASE_LENGTH,
  loadQuickPhrases,
  quoteDraft,
  saveQuickPhrases,
} from '@/services/quick-phrases'
import { transcribeGatewaySpeech, type GatewayCommand } from '@/api/gateway'
import { errorText } from '@/services/workbench-connection'
import {
  VOICE_AUDIO_FORMAT,
  cancelVoiceRecording,
  readRecordedAudioBase64,
  setVoiceIdleHandlers,
  startVoiceRecording,
  stopVoiceRecording,
  voiceInputAvailable,
} from '@/services/voice-input'

const props = defineProps<{
  running?: boolean
  sending?: boolean
  /** 工作台离线：输入、发送和两个 chip 都不可用，避免用户在连不上的时候反复试。 */
  offline?: boolean
  placeholder?: string
  model?: string
  permission?: string
  /** 当前会话 id；传了才按会话缓存草稿，没传（如运行中页）就完全不读写存储。 */
  sessionId?: string
  /** 当前会话可用的斜杠命令；接口不可用时回退到内置的 plan/goal/compact。 */
  commands?: GatewayCommand[]
  /** 子智能体续聊：只保留输入框和发送/停止，不显示附件、模型/权限和斜杠命令。 */
  simple?: boolean
  disableCommands?: boolean
}>()

const emit = defineEmits<{
  send: [text: string, attachments?: PickedAttachment[]]
  stop: []
  pickModel: []
  pickPermission: []
  /** 斜杠命令面板刚打开：页面借此按需刷新命令目录。 */
  commandsOpen: []
}>()

const draft = ref('')
const attachments = ref<PickedAttachment[]>([])
const attaching = ref(false)
// auto-height 在 App 端会把内部容器撑到全高、盖住下面的模型/权限行，
// 这里改成按行数自己算高度：最多 6 行，再多就在输入框内部滚动。
const MAX_INPUT_LINES = 6
// 默认给两行高度：单行输入框在手机上显得局促，也不方便先看一眼再发。
const MIN_INPUT_LINES = 2
const lineCount = ref(MIN_INPUT_LINES)
const inputHeight = computed(() => {
  const lines = Math.min(MAX_INPUT_LINES, Math.max(MIN_INPUT_LINES, lineCount.value))
  return `${lines * 44 + 16}rpx`
})

function onLineChange(event: Event): void {
  const detail = (event as unknown as { detail?: { lineCount?: number } }).detail
  if (typeof detail?.lineCount === 'number') lineCount.value = detail.lineCount
}

// 有内容就允许发送：运行中发出去会进 DSH 队列，执行完自动跑；没内容时按钮才是停止。
const hasDraft = computed(() => draft.value.trim().length > 0 || attachments.value.length > 0)

const canSend = computed(() => hasDraft.value && !props.offline && !props.sending && !attaching.value)

const canAddMore = computed(() => attachments.value.length < MAX_ATTACHMENTS)

/* ---------------- 斜杠命令补全 ---------------- */

// 用户按 Esc 或选过命令后先收起；重新输入时再张开，避免面板一直挡住消息。
const slashDismissed = ref(false)
const slashActiveIndex = ref(0)
const inputFocused = ref(false)

const slashState = computed(() => {
  if (props.offline || props.sending || attaching.value) return null
  if (props.disableCommands) return null
  // 带附件时按普通消息处理，和发送逻辑保持一致。
  if (attachments.value.length > 0) return null
  return slashQuery(draft.value)
})

const slashItems = computed(() => {
  const query = slashState.value ?? ''
  const source = props.commands && props.commands.length > 0 ? props.commands : FALLBACK_SLASH_COMMANDS
  return filterSlashCommands(source, query)
})

const isSlashOpen = computed(() => slashState.value !== null && !slashDismissed.value)

watch(isSlashOpen, (open) => {
  if (open) {
    showQuickPhrases.value = false
    emit('commandsOpen')
  }
})

watch(draft, () => {
  slashDismissed.value = false
  slashActiveIndex.value = 0
})

/** 选中命令：填入 `/name ` 并聚焦输入框，用户接着写目标或参数。 */
function applyCommand(command: GatewayCommand): void {
  draft.value = commandDraft(command.name)
  slashDismissed.value = true
  inputFocused.value = false
  void nextTick(() => {
    inputFocused.value = true
  })
}

/* ---------------- 语音输入（App 端） ---------------- */

const voiceAvailable = voiceInputAvailable()
const recording = ref(false)
const transcribing = ref(false)
let voiceStartedAt = 0

const placeholderText = computed(
  () => props.sending ? '正在发送…' : recording.value ? '正在录音，再点一次麦克风结束'
    : transcribing.value ? '正在识别语音…' : attaching.value ? '正在导入附件…'
    : props.offline ? '工作台离线，暂时不能发送' : props.placeholder || '给工作台发消息…',
)

async function toggleVoice(): Promise<void> {
  if (props.offline || props.sending || transcribing.value) {
    if (props.offline) toast('工作台离线，暂时不能使用语音')
    return
  }
  if (!voiceAvailable) {
    toast('请在手机 App 内使用语音输入')
    return
  }
  if (!recording.value) {
    if (!startVoiceRecording()) {
      toast('无法开始录音')
      return
    }
    voiceStartedAt = Date.now()
    recording.value = true
    return
  }
  recording.value = false
  // 刚点开始就立刻点结束：录不到有效内容，直接取消，避免一直停在“正在识别”。
  if (Date.now() - voiceStartedAt < 500) {
    cancelVoiceRecording()
    toast('说话时间太短')
    return
  }
  transcribing.value = true
  try {
    const { tempFilePath, duration } = await stopVoiceRecording()
    await transcribeRecorded(tempFilePath, duration)
  } catch (cause) {
    toast(errorText(cause, '语音输入失败'))
  } finally {
    transcribing.value = false
  }
}

async function transcribeRecorded(tempFilePath: string, duration: number): Promise<void> {
  if (duration > 0 && duration < 500) {
    toast('说话时间太短')
    return
  }
  const audio = await readRecordedAudioBase64(tempFilePath)
  const result = await transcribeGatewaySpeech({
    audio,
    format: VOICE_AUDIO_FORMAT,
    language: 'zh',
  })
  const text = (result.text ?? '').trim()
  if (text === '') {
    toast('没有识别到语音内容')
    return
  }
  insertText(text)
  toast('已转写')
}

function onVoiceAutoStop(result: { tempFilePath?: string; duration?: number }): void {
  if (!recording.value) return
  recording.value = false
  transcribing.value = true
  const path = result.tempFilePath ?? ''
  void transcribeRecorded(path, Number(result.duration) || 0)
    .catch((cause) => {
      toast(errorText(cause, '语音输入失败'))
    })
    .finally(() => {
      transcribing.value = false
    })
}

function onVoiceError(error: { errMsg?: string }): void {
  if (!recording.value && !transcribing.value) return
  recording.value = false
  transcribing.value = false
  toast(error.errMsg || '录音失败')
}

setVoiceIdleHandlers({ onStop: onVoiceAutoStop, onError: onVoiceError })

/* ---------------- 草稿按会话缓存 ---------------- */

/** 打字时每敲一下都写盘太费；停顿 300ms 再落一次。 */
const DRAFT_SAVE_DELAY = 300
let draftTimer: ReturnType<typeof setTimeout> | null = null
/** 恢复草稿期间挂起自动保存：程序写入不算用户编辑。 */
let restoringDraft = false

function currentSessionId(): string {
  return (props.sessionId ?? '').trim()
}

/** 草稿键：还没有会话 id 时用固定键，保证新建会话页的输入不会因为返回而丢。 */
const DRAFT_NEW_KEY = '__draft_new__'

function draftKey(): string {
  const id = currentSessionId()
  return id === '' ? DRAFT_NEW_KEY : id
}

/** 发送失败时把内容放回输入区：正文和附件一起恢复，避免用户重打。 */
function restoreInput(text: string, files: PickedAttachment[] = []): void {
  restoringDraft = true
  draft.value = text
  attachments.value = [...files]
  const lines = text === '' ? 1 : text.split('\n').length
  lineCount.value = Math.min(MAX_INPUT_LINES, Math.max(1, lines))
  void nextTick(() => {
    restoringDraft = false
    scheduleSave()
  })
}

/**
 * 附件里的 File 既不能序列化、跨页面也活不下来，草稿只留能重建列表的元数据；
 * 恢复时 file 留空，App 端只按私有缓存地址读取。
 */
function toDraftAttachment(file: PickedAttachment): DraftAttachment {
  const attachment: DraftAttachment = { name: file.name, size: file.size, path: file.path }
  if (file.mediaType) attachment.mediaType = file.mediaType
  return attachment
}

function snapshotDraft(): ComposerDraft {
  return {
    text: draft.value,
    attachments: attachments.value.map(toDraftAttachment),
    savedAt: Date.now(),
  }
}

function stopDraftTimer(): void {
  if (draftTimer === null) return
  clearTimeout(draftTimer)
  draftTimer = null
}

function hasDraftContent(): boolean {
  return draft.value.trim() !== '' || attachments.value.length > 0
}

/**
 * 立刻把当前输入写进指定会话的草稿（默认当前会话）。
 * 空内容时反过来清掉旧草稿，免得走的时候留下一个过期空壳。
 */
function flushDraft(sessionId = draftKey()): void {
  stopDraftTimer()
  if (sessionId === '') return
  if (!hasDraftContent()) {
    clearDraft(sessionId)
    return
  }
  saveDraft(sessionId, snapshotDraft())
}

function scheduleSave(): void {
  stopDraftTimer()
  draftTimer = setTimeout(() => {
    draftTimer = null
    flushDraft()
  }, DRAFT_SAVE_DELAY)
}

function restoreDraft(sessionId: string): void {
  const cached = readDraft(sessionId === '' ? DRAFT_NEW_KEY : sessionId)
  // 恢复是程序写入，不是用户编辑：先挂起自动保存，等这一轮响应式刷新跑完再解除。
  // 否则刚读出来的内容会被原样写回去，白白刷新 savedAt，让 7 天过期判断失效。
  restoringDraft = true
  draft.value = cached?.text ?? ''
  attachments.value = (cached?.attachments ?? []).map((file) => {
    const picked: PickedAttachment = { name: file.name, size: file.size, path: file.path }
    if (file.mediaType) picked.mediaType = file.mediaType
    if (isPicture(picked)) picked.kind = 'image'
    return picked
  })
  // 恢复长文本时要按换行数把输入框撑开；上限和手动输入一致，避免盖住下面的工具栏。
  const lines = draft.value === '' ? 1 : draft.value.split('\n').length
  lineCount.value = Math.min(MAX_INPUT_LINES, Math.max(1, lines))
  void nextTick(() => {
    restoringDraft = false
  })
}

watch([draft, attachments], () => {
  if (restoringDraft) return
  scheduleSave()
})

watch(
  () => props.sessionId,
  (sessionId, previousSessionId) => {
    const next = (sessionId ?? '').trim()
    const previous = (previousSessionId ?? '').trim()
    if (previous !== '') {
      // 切换会话前先把上一会话还没落盘的内容存好，否则防抖计时器会把旧内容写到新会话键上。
      flushDraft(previous)
    } else {
      stopDraftTimer()
      // 会话 id 是异步拿到的（先打字、后拿到 id）：这段输入属于刚进入的会话，
      // 直接挂到新键上，不能被存储里的旧草稿覆盖掉。
      if (next !== '' && hasDraftContent()) {
        saveDraft(next, snapshotDraft())
        return
      }
    }
    restoreDraft(next)
  },
)

onMounted(() => {
  restoreDraft(currentSessionId())
})

// 直接离开页面时（如返回上一页）不会再触发 sessionId 变化，这里兜底补存最后一次输入。
let disposed = false
onBeforeUnmount(() => {
  disposed = true
  if (recording.value) cancelVoiceRecording()
  setVoiceIdleHandlers({})
  flushDraft()
})

/** 附件菜单：点“+”在按钮上方弹出气泡，选图片还是文件。 */
const attachMenu = ref(false)
// 常用语与粘贴：和附件一样从“+”菜单进入，不额外占输入区工具栏。
const quickPhrases = ref<string[]>(loadQuickPhrases())
const showQuickPhrases = ref(false)

function focusInput(): void {
  inputFocused.value = false
  void nextTick(() => {
    inputFocused.value = true
  })
}

function insertText(text: string): void {
  if (text === '') return
  const next = draft.value.trim() === '' ? text : `${draft.value}\n${text}`
  draft.value = next.slice(0, 8000)
  slashDismissed.value = true
  focusInput()
}

/** 把一条消息引用到输入框（最多 6 行），用户接着写自己的回复。 */
function insertQuote(text: string): void {
  const quote = quoteDraft(text)
  if (quote === '') return
  const next = draft.value.trim() === '' ? `${quote}\n\n` : `${quote}\n\n${draft.value}`
  draft.value = next.slice(0, 8000)
  slashDismissed.value = true
  focusInput()
}

function toggleQuickPhrases(): void {
  attachMenu.value = false
  if (props.offline || props.sending) return
  showQuickPhrases.value = !showQuickPhrases.value
}

function pickQuickPhrase(text: string): void {
  showQuickPhrases.value = false
  insertText(text)
}

function saveDraftAsPhrase(): void {
  const text = draft.value.trim().slice(0, MAX_QUICK_PHRASE_LENGTH)
  if (text === '') {
    toast('先输入要保存的内容')
    return
  }
  if (quickPhrases.value.includes(text)) {
    toast('已在常用语里')
    return
  }
  quickPhrases.value = saveQuickPhrases([text, ...quickPhrases.value])
  toast('已存为常用语')
}

function removeQuickPhrase(text: string): void {
  uni.showModal({
    title: '删除常用语',
    content: `删除「${text}」？`,
    confirmText: '删除',
    confirmColor: '#d93025',
    success: (result) => {
      if (!result.confirm) return
      quickPhrases.value = saveQuickPhrases(quickPhrases.value.filter((item) => item !== text))
      toast('已删除')
    },
  })
}

function pasteFromClipboard(): void {
  attachMenu.value = false
  uni.getClipboardData({
    success: (result) => {
      const text = String(result.data ?? '').trim()
      if (text === '') {
        toast('剪贴板为空')
        return
      }
      insertText(text)
      toast('已粘贴')
    },
    fail: () => toast('读取剪贴板失败'),
  })
}

function toggleAttachMenu(): void {
  if (props.offline || props.sending || attaching.value || !canAddMore.value) return
  showQuickPhrases.value = false
  attachMenu.value = !attachMenu.value
}

async function attach(source: 'image' | 'file' | 'camera'): Promise<void> {
  attachMenu.value = false
  if (props.offline || props.sending || attaching.value || !canAddMore.value) return
  const destination = draftKey()
  attaching.value = true
  try {
    const remaining = MAX_ATTACHMENTS - attachments.value.length
    const picked = source === 'camera'
      ? await chooseCameraPhoto()
      : source === 'image'
        ? await chooseImages(remaining)
        : await chooseAttachments(remaining)
    if (disposed || destination !== draftKey()) {
      picked.forEach(releaseAttachment)
      return
    }
    // 同名同大小的文档内容可能不同，不能据此丢弃新导入的副本。
    attachments.value = [...attachments.value, ...picked]
  } catch (error) {
    const message = error instanceof Error ? error.message : '选择文件失败'
    if (message !== '已取消选择') toast(message)
  } finally {
    attaching.value = false
  }
}

function removeAttachment(index: number): void {
  const file = attachments.value[index]
  if (file) releaseAttachment(file)
  attachments.value = attachments.value.filter((_item, itemIndex) => itemIndex !== index)
}

function isPicture(file: PickedAttachment): boolean {
  return !!file.path && (file.kind === 'image' || !!file.mediaType?.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name))
}

function previewAttachment(file: PickedAttachment): void {
  const urls = attachments.value.filter(isPicture).map((item) => item.path)
  uni.previewImage({ current: file.path, urls, fail: () => toast('无法预览图片，请重新选择') })
}

function fileType(name: string): string {
  return name.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toUpperCase() || '文件'
}

function shortName(name: string): string {
  const chars = Array.from(name.replace(/\.[a-z0-9]{1,10}$/i, '') || name)
  return chars.length > 13 ? chars.slice(0, 8).join('') + '…' + chars.slice(-4).join('') : chars.join('')
}

function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function send(): void {
  if (props.sending) return
  if (props.offline) {
    toast('工作台离线，暂时不能发送')
    return
  }
  if (recording.value) {
    cancelVoiceRecording()
    recording.value = false
  }
  // 面板还开着说明用户还没选完命令：先补全，不把半截 "/go" 当成命令发出去。
  if (isSlashOpen.value && slashItems.value.length > 0) {
    applyCommand(slashItems.value[slashActiveIndex.value] ?? slashItems.value[0])
    return
  }
  const value = draft.value.trim()
  if ((!value && attachments.value.length === 0) || attaching.value) return
  emit('send', value, attachments.value.length > 0 ? [...attachments.value] : undefined)
  // 内容已经交给父级发送：清空输入并立刻删草稿，避免下次进会话又冒出已发出的内容。
  stopDraftTimer()
  draft.value = ''
  attachments.value = []
  lineCount.value = 1
  clearDraft(draftKey())
}

/** Enter 发送、Shift+Enter 换行；中文输入法组字期间的 Enter 绝不能当成发送。 */
function onKeydown(event: Event): void {
  const keyboard = event as KeyboardEvent
  // 面板打开时，键盘优先用于选命令，不能直接把半截 "/go" 发出去。
  if (isSlashOpen.value) {
    if (keyboard.key === 'Escape') {
      keyboard.preventDefault()
      slashDismissed.value = true
      return
    }
    if (keyboard.key === 'ArrowDown' || keyboard.key === 'ArrowUp') {
      keyboard.preventDefault()
      const count = slashItems.value.length
      if (count > 0) {
        const delta = keyboard.key === 'ArrowDown' ? 1 : -1
        slashActiveIndex.value = (slashActiveIndex.value + delta + count) % count
      }
      return
    }
    if (keyboard.key === 'Enter' && !keyboard.shiftKey) {
      if (keyboard.isComposing || keyboard.keyCode === 229) return
      const picked = slashItems.value[slashActiveIndex.value]
      if (picked) {
        keyboard.preventDefault()
        applyCommand(picked)
        return
      }
    }
  }
  if (keyboard.key !== 'Enter' || keyboard.shiftKey) return
  if (keyboard.isComposing || keyboard.keyCode === 229) return
  keyboard.preventDefault()
  send()
}

function pick(kind: 'model' | 'permission'): void {
  if (props.offline) {
    toast('工作台离线，暂时不能修改')
    return
  }
  if (kind === 'model') emit('pickModel')
  else emit('pickPermission')
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}

defineExpose({ restoreInput, insertQuote })
</script>

<template>
  <view class="cw-composer-seat">
    <view v-if="isSlashOpen" class="cw-slash-layer">
      <SlashCommandPanel
        :commands="slashItems"
        :query="slashState ?? ''"
        :active-index="slashActiveIndex"
        @pick="applyCommand"
      />
    </view>
    <view v-if="showQuickPhrases && !isSlashOpen" class="cw-slash-layer">
      <view class="cw-quick-panel">
        <view class="cw-quick-head">
          <text class="cw-quick-title">常用语</text>
          <view
            class="cw-quick-save"
            :class="{ 'is-disabled': draft.trim() === '' }"
            role="button"
            @tap="saveDraftAsPhrase"
          >
            存为常用语
          </view>
          <view class="cw-quick-close" role="button" aria-label="关闭常用语" @tap="showQuickPhrases = false">
            <AppIcon name="x" :size="13" tone="muted" />
          </view>
        </view>
        <scroll-view class="cw-quick-list" scroll-x :show-scrollbar="false">
          <view class="cw-quick-track">
            <view
              v-for="phrase in quickPhrases"
              :key="phrase"
              class="cw-quick-chip"
              role="button"
              @tap="pickQuickPhrase(phrase)"
              @longpress="removeQuickPhrase(phrase)"
            >
              {{ phrase }}
            </view>
          </view>
        </scroll-view>
        <text class="cw-quick-hint">点一下填入输入框，长按删除</text>
      </view>
    </view>
    <view class="cw-input-card" :class="{ 'is-offline': offline }">
      <scroll-view v-if="attachments.length" class="cw-attachment-list" scroll-x :show-scrollbar="false">
        <view class="cw-attachment-track">
          <view v-for="(file, index) in attachments" :key="file.path + index" class="cw-attachment">
            <image v-if="isPicture(file)" class="cw-thumb" mode="aspectFill" :src="file.path"
              role="button" :aria-label="'预览 ' + file.name" @tap.stop="previewAttachment(file)" />
            <view v-else class="cw-document" @tap="toast(file.name)">
              <view class="cw-file-icon"><AppIcon name="file" :size="21" tone="primary" /></view>
              <view class="cw-file-info">
                <text class="cw-attachment-name">{{ shortName(file.name) }}</text>
                <text class="cw-attachment-size">{{ fileType(file.name) }}{{ file.size ? ' · ' + fileSize(file.size) : '' }}</text>
              </view>
            </view>
            <view class="cw-attachment-remove" role="button" :aria-label="'移除 ' + file.name" @tap.stop="removeAttachment(index)">
              <view class="cw-close-dot">×</view>
            </view>
          </view>
        </view>
      </scroll-view>
      <view class="cw-input-row">
        <textarea
          v-model="draft"
          class="cw-input"
          :style="{ height: inputHeight }"
          :disabled="offline || sending"
          :auto-height="false"
          :maxlength="8000"
          :show-confirm-bar="false"
          :placeholder="placeholderText"
          placeholder-class="cw-placeholder"
          :confirm-type="'send'"
          :focus="inputFocused"
          @linechange="onLineChange"
          @keydown="onKeydown"
          @blur="inputFocused = false"
          @confirm="send"
        />
        <view
          v-if="running && !sending && !offline && !hasDraft"
          class="cw-send is-stop"
          role="button"
          aria-label="停止运行"
          @tap="emit('stop')"
        >
          <AppIcon name="stop" :size="20" tone="white" />
        </view>
        <view
          v-else
          class="cw-send"
          :class="{ 'is-idle': !canSend }"
          role="button"
          :aria-label="offline ? '工作台离线，暂时不能发送' : canSend ? '发送' : '输入内容后可发送'"
          @tap="send"
        >
          <AppIcon name="arrow-up" :size="18" :stroke-width="2.4" :tone="canSend ? 'white' : 'faint'" />
        </view>
      </view>
      <view v-if="!simple" class="cw-toolbar">
        <view
          v-if="voiceAvailable"
          class="cw-add"
          :class="{ 'is-disabled': offline || sending || transcribing, 'is-open': recording }"
          role="button"
          :aria-label="recording ? '结束录音' : '语音输入'"
          @tap="toggleVoice"
        >
          <text v-if="transcribing" class="cw-add-loading">…</text>
          <AppIcon v-else name="microphone" :size="16" :stroke-width="2" :tone="recording ? 'primary' : 'muted'" />
        </view>
        <view class="cw-add-wrap">
          <view
            class="cw-add"
            :class="{ 'is-disabled': offline || sending || attaching || !canAddMore, 'is-open': attachMenu }"
            role="button"
            :aria-label="canAddMore ? '选择图片或文件' : `最多 ${MAX_ATTACHMENTS} 个文件`"
            @tap="toggleAttachMenu"
          >
            <AppIcon v-if="!attaching" name="plus" :size="16" :stroke-width="2.2" tone="muted" />
            <text v-else class="cw-add-loading">…</text>
          </view>
          <view v-if="attachMenu" class="cw-add-mask" @tap="attachMenu = false" />
          <view v-if="attachMenu" class="cw-add-menu">
            <view class="cw-add-item" role="button" @tap="toggleQuickPhrases">
              <AppIcon name="sparkle" :size="15" :stroke-width="1.9" tone="muted" />
              <text>常用语</text>
            </view>
            <view class="cw-add-item" role="button" @tap="pasteFromClipboard">
              <AppIcon name="copy" :size="15" :stroke-width="1.9" tone="muted" />
              <text>粘贴</text>
            </view>
            <view class="cw-add-item" role="button" @tap="attach('image')">
              <AppIcon name="image" :size="15" :stroke-width="1.9" tone="muted" />
              <text>图片</text>
            </view>
            <view class="cw-add-item" role="button" @tap="attach('camera')">
              <AppIcon name="camera" :size="15" :stroke-width="1.9" tone="muted" />
              <text>拍照</text>
            </view>
            <view class="cw-add-item" role="button" @tap="attach('file')">
              <AppIcon name="file" :size="15" :stroke-width="1.9" tone="muted" />
              <text>文件</text>
            </view>
          </view>
        </view>
        <view
          class="cw-chip"
          :class="{ 'is-disabled': offline }"
          role="button"
          aria-label="选择权限"
          @tap="pick('permission')"
        >
          <AppIcon name="shield" :size="12" :stroke-width="2" tone="muted" />
          <text>{{ permission || '默认权限' }}</text>
          <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
        </view>
        <view
          class="cw-chip cw-chip-model"
          :class="{ 'is-disabled': offline }"
          role="button"
          aria-label="选择模型"
          @tap="pick('model')"
        >
          <text class="cw-chip-text">{{ model || '默认模型' }}</text>
          <AppIcon name="chevron-down" :size="11" :stroke-width="2" tone="muted" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-composer-seat {
  flex: none;
  /* 斜杠命令面板以输入区为基准向上浮出。 */
  position: relative;
  /* 输入区就是底部整条白底，内容宽度铺满屏幕，避免外面再套一层不同色的背景。 */
  padding: 4rpx 0 calc(8rpx + env(safe-area-inset-bottom));
  background: var(--surface);
  border-top: 1rpx solid var(--line);
  /* 输入区顶部留一点圆角，和页面内容衔接更柔和。 */
  border-radius: 28rpx 28rpx 0 0;
  /* 不裁剪子元素：附件气泡要从“+”上方弹出来，超出输入区也得完整显示。 */
}

.cw-slash-layer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 100%;
  z-index: 60;
  padding: 0 24rpx 10rpx;
}

.cw-quick-panel {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 16rpx 18rpx;
  border: 1rpx solid var(--line);
  border-radius: 20rpx;
  background: var(--surface);
  box-shadow: 0 16rpx 40rpx rgba(15, 23, 42, 0.16);
}

.cw-quick-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.cw-quick-title {
  font-size: 22rpx;
  font-weight: 600;
  color: var(--muted);
}

.cw-quick-save {
  margin-left: auto;
  padding: 4rpx 10rpx;
  font-size: 22rpx;
  color: var(--primary);
}

.cw-quick-save.is-disabled {
  opacity: 0.4;
}

.cw-quick-close {
  width: 40rpx;
  height: 40rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface-2);
}

.cw-quick-list {
  width: 100%;
  white-space: nowrap;
}

.cw-quick-track {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 4rpx 2rpx;
}

.cw-quick-chip {
  display: inline-flex;
  align-items: center;
  height: 60rpx;
  padding: 0 20rpx;
  border: 1rpx solid var(--line);
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: 24rpx;
}

.cw-quick-hint {
  font-size: 20rpx;
  color: var(--faint);
}

.cw-input-card {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  width: 100%;
  padding: 6rpx 24rpx 6rpx;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.cw-input-card.is-offline {
  background: transparent;
  box-shadow: none;
}

.cw-input-card.is-offline .cw-input {
  color: var(--muted);
}

.cw-input-row {
  display: flex;
  /* 发送按钮在输入框高度变化时保持上下居中，不再贴着最后一行。 */
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.cw-input {
  flex: 1;
  min-width: 0;
  min-height: 88rpx;
  max-height: 300rpx;
  padding: 4rpx 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: var(--text-md);
  line-height: 44rpx;
}

.cw-placeholder {
  color: var(--faint);
}

.cw-send {
  width: 80rpx;
  height: 80rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 6rpx 16rpx rgba(22, 119, 255, 0.28);
  transition: background-color 160ms ease, transform 160ms ease, box-shadow 160ms ease;
}

.cw-send:active {
  transform: scale(0.94);
}

/* 空输入时发送键退成装饰态，不再是一颗看起来能点的实心按钮。 */
.cw-send.is-idle {
  background: var(--surface-3);
  box-shadow: none;
}

.cw-send.is-stop {
  background: var(--primary);
  box-shadow: 0 6rpx 16rpx rgba(22, 119, 255, 0.28);
}

.cw-attachment-list {
  width: 100%;
  white-space: nowrap;
}

.cw-attachment-track {
  display: inline-flex;
  align-items: center;
  gap: 24rpx;
  padding: 24rpx 24rpx 10rpx 0;
}

.cw-attachment {
  position: relative;
  flex: none;
}

.cw-thumb, .cw-document {
  display: flex;
  height: 124rpx;
  border-radius: 20rpx;
  background: var(--surface-2);
  border: 1rpx solid var(--line);
  box-sizing: border-box;
}

.cw-thumb { width: 124rpx; }

.cw-document {
  width: 316rpx;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx 22rpx 16rpx 16rpx;
}

.cw-file-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 66rpx;
  height: 76rpx;
  border-radius: 14rpx;
  background: var(--primary-soft);
}

.cw-file-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 6rpx;
}

.cw-attachment-name, .cw-attachment-size {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 26rpx;
  font-weight: 500;
  color: var(--ink);
}

.cw-attachment-size {
  font-size: 22rpx;
  color: var(--muted);
  font-weight: 400;
}

.cw-attachment-remove, .cw-close-dot {
  display: flex;
  align-items: center;
  justify-content: center;
}

.cw-attachment-remove {
  position: absolute;
  top: -24rpx;
  right: -24rpx;
  width: 68rpx;
  height: 68rpx;
  z-index: 1;
}

.cw-close-dot {
  width: 38rpx;
  height: 38rpx;
  background: #394455;
  color: #fff;
  border: 3rpx solid var(--surface);
  border-radius: 50%;
  font-size: 30rpx;
  line-height: 1;
}

.cw-toolbar {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  padding: 0 0 0 2rpx;
}

.cw-add {
  width: 56rpx;
  height: 56rpx;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface-2);
  transition: background-color 160ms ease;
}

.cw-add-wrap {
  position: relative;
  flex: none;
  display: flex;
}

.cw-add.is-open {
  background: rgba(22, 119, 255, 0.14);
}

/* 附件气泡：透明遮罩负责点空白关闭，菜单压在遮罩之上，锚在“+”上方。 */
.cw-add-mask {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: transparent;
}

.cw-add-menu {
  position: absolute;
  left: 0;
  bottom: calc(100% + 12rpx);
  z-index: 50;
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  padding: 8rpx;
  border-radius: 20rpx;
  border: 1rpx solid var(--line);
  background: var(--surface);
  box-shadow: 0 16rpx 40rpx rgba(15, 23, 42, 0.18);
}

.cw-add-item {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 20rpx 22rpx;
  border-radius: 12rpx;
  color: var(--ink);
  font-size: 28rpx;
}

.cw-add-item:active {
  background: var(--surface-2);
}

.cw-add.is-disabled {
  opacity: 0.55;
}

.cw-add-loading {
  color: var(--faint);
  font-size: 24rpx;
  line-height: 1;
}

.cw-chip {
  min-height: 56rpx;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--text-xs);
  line-height: 40rpx;
  font-weight: 550;
  white-space: nowrap;
}

.cw-chip-model {
  margin-left: auto;
  max-width: 46%;
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
}

/* text 是 flex 子项，省略号必须落在真正承载文字的元素上；
 * 只在 chip 容器上写 text-overflow 不会生效。 */
.cw-chip-text {
  display: block;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cw-chip.is-disabled {
  color: var(--faint);
  opacity: 0.55;
}
</style>
