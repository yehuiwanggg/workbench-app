<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import ChatRunPanel from '@/components/chat/ChatRunPanel.vue'
import ChatChangesCard from '@/components/chat/ChatChangesCard.vue'
import type { ChatTimelineItem, RunPanelView } from '@/components/chat/turn-model'
import type { GatewayChangesSummary, GatewayImageRef } from '@/api/gateway'
import { accumulateUpwardScroll, FOLLOW_RELEASE_FALLBACK_DELTA, shouldReleaseFollow } from '@/utils/chat-scroll'
import { messageTime } from '@/utils/format'
import { userMessageFiles, userMessageText } from '@/utils/user-message'

/**
 * 会话时间线：负责消息列表渲染、滚动跟随和历史分页时的位置补偿。
 * 数据拉取/实时流仍由页面负责，这里只接收渲染所需的数据和回调。
 */
const props = defineProps<{
  messages: ChatTimelineItem[]
  imageData: Record<string, string>
  runPanelAt: (index: number) => RunPanelView | null
  changesAt: (index: number) => GatewayChangesSummary | null
  liveAssistant: string
  liveStreaming: boolean
  /** 本轮还在跑（含等待首条 token）：底部固定显示「正在生成」。 */
  generating: boolean
  showTyping: boolean
  hasMoreHistory: boolean
  loadingHistory: boolean
  ready: boolean
  sessionId: string
  reviewable?: boolean
}>()

const emit = defineEmits<{
  (event: 'load-history'): void
  (event: 'preview-image', ref: GatewayImageRef): void
  (event: 'message-action', role: 'user' | 'assistant', item: ChatTimelineItem): void
  (event: 'review-reject', feedback: string): void
}>()

// 补历史时不用 scroll-into-view 跳回去（会先闪一下再跳），改成量出新增内容高度后
// 直接把 scroll-top 补偿到原来的消息位置。
const anchor = ref('')
const scrollTopValue = ref(0)
// 流式输出时用瞬时贴底，只有用户主动回到底部（点「最新」、发送消息）才带动画。
const scrollAnimated = ref(false)
// 用户往上翻历史时不抢滚动位置；回到底部后恢复自动跟随。
const stickToBottom = ref(true)
const showJump = ref(false)
// 首次进入会话会把列表定位到最新消息，过程中 scroll-view 可能回一次"到顶"；
// 这个标记保证只有定位完成后的真实上滑才触发自动补历史。
const historyReady = ref(false)
// 记录上一次滚动位置，只对「手指正在滑/刚滑完」的滚动做方向判断；不依赖 scrollHeight 与视口高度换算。
let lastScrollTop = 0
// 连续上滑累计像素：慢速拖动每次回调只有几像素，靠累计才能识别出用户真的在往上翻。
let scrollUpDistance = 0
// 手指是否按在滚动区上；按住期间以及刚松手的惯性阶段，自动贴底要让路。
let userTouching = false
let lastTouchAt = 0
let liveScrollTimer: ReturnType<typeof setTimeout> | null = null
// 程序化贴底（scroll-into-view）在人少的内容上也会先产生一次大负向滚动事件；
// App-Plus 上这次事件经常被误判成“用户上滑”，贴底随后被关掉、页面停在半空。
// 贴底后的一小段窗口内只记录位置，不做跟随释放。
let programmaticUntil = 0
let settleTimers: ReturnType<typeof setTimeout>[] = []

watch(
  () => props.ready,
  (value) => {
    historyReady.value = value
  },
  { immediate: true },
)

/** 用户明确要回到底部（发送、点「最新」、首次加载）：重新打开自动贴底。 */
async function scrollToBottom(animate = false): Promise<void> {
  stickToBottom.value = true
  showJump.value = false
  scrollUpDistance = 0
  await scrollToAnchor(animate)
  scheduleSettle()
}

/**
 * 首次进入时列表高度还在变（图片、markdown、字体异步排版），一次贴底可能只贴到
 * 当时的底部。这里在布局稳定前再补两次；用户一上手就停（stickToBottom/触摸判定）。
 */
function scheduleSettle(): void {
  clearSettle()
  const repin = (): void => {
    if (!stickToBottom.value || userTouching) return
    void scrollToAnchor(false)
  }
  settleTimers = [setTimeout(repin, 120), setTimeout(repin, 420)]
}

function clearSettle(): void {
  for (const timer of settleTimers) clearTimeout(timer)
  settleTimers = []
}

// 进入会话后的贴底窗口：刚进页面时 markdown/图片/长回复还在陆续渲染，只做一次或两次
// 贴底会停在“最后一轮回复的开头”。窗口内只要内容变长就重新贴底；用户一碰屏幕立刻让位。
const ENTER_PIN_WINDOW_MS = 2_500
let enterPinDeadline = 0
let enterPinTimers: ReturnType<typeof setTimeout>[] = []

function enterPin(): void {
  if (Date.now() > enterPinDeadline || userTouching) return
  // 进入时的姿态就是看最新消息，这里直接复位跟随状态，不受中途的滚动事件影响。
  stickToBottom.value = true
  showJump.value = false
  void scrollToAnchor(false)
}

function stopEnterPin(): void {
  enterPinDeadline = 0
  for (const timer of enterPinTimers) clearTimeout(timer)
  enterPinTimers = []
}

onMounted(() => {
  enterPinDeadline = Date.now() + ENTER_PIN_WINDOW_MS
  for (const delay of [0, 100, 260, 600, 1_200, 2_000]) {
    enterPinTimers.push(setTimeout(enterPin, delay))
  }
})

// 窗口内消息列表变长（补了历史、快照带了更多轮）也重新贴底。
watch(
  () => props.messages.length,
  () => {
    enterPin()
  },
)

/** 这一条是不是本轮的最后一条内容（下一条是用户消息、错误提示或列表结束）。 */
function isTurnEnd(index: number): boolean {
  const next = props.messages[index + 1]
  return next === undefined || next.role === 'user' || next.role === 'error'
}

/** 进程中断/退出登录导致的停止沿用桌面端「任务已停止」标题，其余是「本轮运行失败」。 */
function errorTitleOf(item: ChatTimelineItem): string {
  return item.code === 'ACCOUNT_SIGNED_OUT' || item.code === 'INTERRUPTED'
    ? '任务已停止'
    : '本轮运行失败'
}

/** 图片按宽度自适应，加载完才占满高度；贴底状态要跟着重新贴一次。 */
function onMediaSettled(): void {
  if (stickToBottom.value) scheduleFollow()
}

/** 流式输出、轮询和工具事件触发的自动贴底；执行时重新确认贴底意愿。 */
async function autoScrollToBottom(): Promise<void> {
  if (!stickToBottom.value || userTouching) return
  await scrollToAnchor(false)
}

/** 流式输出节流：连续 token 不每次都触发布局，80ms 合并一次。 */
function scheduleFollow(): void {
  if (!stickToBottom.value || userTouching || liveScrollTimer !== null) return
  liveScrollTimer = setTimeout(() => {
    liveScrollTimer = null
    if (!stickToBottom.value || userTouching) return
    void autoScrollToBottom()
  }, 80)
}

async function scrollToAnchor(animate: boolean): Promise<void> {
  scrollAnimated.value = animate
  // 接下来的滚动事件是程序化贴底产生的，不能当成用户上滑。
  programmaticUntil = Date.now() + 500
  await nextTick()
  // scroll-into-view 只有值真正变化才会滚动；先清空再设目标，重复贴底才生效。
  anchor.value = ''
  await nextTick()
  anchor.value = 'chat-bottom'
}

function onScroll(event: Event): void {
  const detail = (event as unknown as { detail?: { scrollTop?: number } }).detail
  const top = detail?.scrollTop
  if (typeof top !== 'number') return
  const delta = top - lastScrollTop
  lastScrollTop = top
  // 只有手指参与（含刚松手的惯性）才可能是用户上滑；正文自己变长变短、程序化贴底
  // 也会产生滚动事件，把它们当成「离开底部」会让跟随莫名其妙地停掉。
  const fingerScrolling = userTouching || Date.now() - lastTouchAt < 800
  // scrolltoupper 只在「越过」上边界时触发；如果上一页补完仍停在上边界内，
  // 用户继续上拉不会再触发事件，这里用滚动位置兜底，避免必须点一下提示才能加载。
  if (fingerScrolling && top <= 8 && historyReady.value && props.hasMoreHistory) emit('load-history')
  if (!fingerScrolling) {
    // 程序化贴底/补历史后的滚动事件不参与跟随释放判断。
    if (Date.now() < programmaticUntil) return
    // 兜底：个别基座收不到触摸事件时，退化回大阈值判断，至少不会完全卡死跟随。
    if (delta <= -FOLLOW_RELEASE_FALLBACK_DELTA) {
      stickToBottom.value = false
      showJump.value = true
    }
    return
  }
  scrollUpDistance = accumulateUpwardScroll(scrollUpDistance, delta)
  if (!shouldReleaseFollow(scrollUpDistance)) return
  scrollUpDistance = 0
  stickToBottom.value = false
  showJump.value = true
}

function onTouchStart(): void {
  // 用户已经上手，进入时段的自动贴底立刻停止，不能再把人拽回去。
  stopEnterPin()
  userTouching = true
  lastTouchAt = Date.now()
  scrollUpDistance = 0
}

function onTouchEnd(): void {
  userTouching = false
  lastTouchAt = Date.now()
}

function onScrollToLower(): void {
  stickToBottom.value = true
  showJump.value = false
}

function onScrollToUpper(): void {
  // 只认用户自己的上滑：进入会话时的定位、轮询重排都不该自动补一页历史。
  if (!historyReady.value) return
  if (props.hasMoreHistory) emit('load-history')
}

function messageElementId(key: string): string {
  return `msg-${key}`
}

/** 事件时间可能是秒或毫秒，统一成毫秒。 */
function normalizeTimeMs(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return value < 1_000_000_000_000 ? value * 1000 : value
}

/**
 * 用户气泡只展示本人输入的内容：附件改用缩略图和文件条，排在文字上面。
 */
function displayUserText(item: ChatTimelineItem): string {
  return userMessageText(item.text ?? '')
}

/** 文档附件名（图片走缩略图，不再单列）。 */
function userFiles(item: ChatTimelineItem): string[] {
  const files = userMessageFiles(item.text ?? '')
  const imageNames = new Set((item.imageRefs ?? []).map((ref) => ref.name ?? ''))
  return files.filter((name) => !imageNames.has(name))
}

/** 聊天记录的时间标签：当天只给时分，更早的带日期（会话可能跨天，只给时分看不出来）。 */
function messageTimeOf(value?: number): string {
  const ms = normalizeTimeMs(value)
  return ms === 0 ? '' : messageTime(ms)
}

/** 量一个消息节点在视口里的 top；节点还没渲染时返回 null。 */
function elementTopOf(elementId: string): Promise<number | null> {
  return new Promise((resolve) => {
    uni.createSelectorQuery()
      .select(`#${elementId}`)
      .boundingClientRect((result) => {
        const rect = Array.isArray(result) ? result[0] : result
        resolve(rect && typeof rect.top === 'number' ? rect.top : null)
      })
      .exec()
  })
}

interface HistoryAnchor {
  id: string
  top: number
}

/** 补历史前记录第一条有 DOM 的消息位置；工具行不单独渲染，锚点必须落在真正有 DOM 的消息上。 */
async function captureHistoryAnchor(): Promise<HistoryAnchor | null> {
  const anchorKey = props.messages.find(
    (item) => item.role === 'user' || (item.role === 'assistant' && item.text !== ''),
  )?.key
  if (!anchorKey) return null
  const id = messageElementId(anchorKey)
  const top = await elementTopOf(id)
  return top === null ? null : { id, top }
}

/** 历史页插入后把位置补回原处，读者视线里那条消息不会动。 */
async function applyHistoryInsert(previous: HistoryAnchor | null): Promise<void> {
  if (!previous) return
  await nextTick()
  const afterTop = await elementTopOf(previous.id)
  if (afterTop === null) return
  const delta = afterTop - previous.top
  if (Math.abs(delta) <= 1) return
  const target = Math.max(0, lastScrollTop + delta)
  scrollAnimated.value = false
  // 补偿也是一次程序化滚动，期间不参与跟随释放判断。
  programmaticUntil = Date.now() + 500
  // scroll-top 只在绑定值变化时生效：上一页补偿后绑定值可能残留成和这次
  // 目标相同的数字，直接赋值会被当成「没变化」而忽略，视图停在顶部，
  // 下一次上拉就再也触发不了 scrolltoupper。先把绑定值对齐当前真实位置。
  if (scrollTopValue.value !== lastScrollTop) {
    scrollTopValue.value = lastScrollTop
    await nextTick()
  }
  scrollTopValue.value = target
  lastScrollTop = target
}

onUnmounted(() => {
  clearSettle()
  stopEnterPin()
  if (liveScrollTimer !== null) clearTimeout(liveScrollTimer)
})

defineExpose({ scrollToBottom, autoScrollToBottom, scheduleFollow, captureHistoryAnchor, applyHistoryInsert })
</script>

<template>
  <view class="cw-chat-body">
    <scroll-view
      class="cw-scroll"
      scroll-y
      :scroll-into-view="anchor"
      :scroll-top="scrollTopValue"
      :scroll-with-animation="scrollAnimated"
      :lower-threshold="24"
      :upper-threshold="80"
      @scroll="onScroll"
      @scrolltolower="onScrollToLower"
      @scrolltoupper="onScrollToUpper"
      @touchstart="onTouchStart"
      @touchend="onTouchEnd"
      @touchcancel="onTouchEnd"
    >
      <view v-if="hasMoreHistory" class="cw-history-more" role="button" @tap="emit('load-history')">
        <text>{{ loadingHistory ? '加载中…' : '下拉加载更多历史' }}</text>
      </view>

      <view v-if="messages.length === 0 && !showTyping" class="cw-empty cw-empty-inline">
        <view class="cw-empty-mark"><AppIcon name="message" :size="26" tone="primary" /></view>
        <text class="cw-empty-title">开始对话</text>
        <text class="cw-empty-text">在下方输入问题，回复会实时出现在这里。</text>
      </view>

      <template v-for="(item, index) in messages" :key="item.key">
        <ChatRunPanel :run="runPanelAt(index)" :image-src="imageData" :changes="changesAt(index)" />
        <view v-if="item.role === 'user'" :id="messageElementId(item.key)" class="cw-user-row">
          <!-- 附件排在文字上面：图片是缩略图，文档是文件条，气泡里只留用户输入的文字。 -->
          <view
            v-if="(item.imageRefs && item.imageRefs.length) || userFiles(item).length"
            class="cw-user-attachments"
          >
            <view v-for="ref in item.imageRefs" :key="ref.attachmentId" class="cw-user-thumb-wrap">
              <image
                class="cw-user-thumb"
                :src="imageData[ref.attachmentId] || ''"
                mode="aspectFill"
                @load="onMediaSettled"
                @tap="emit('preview-image', ref)"
              />
              <view v-if="item.pending" class="cw-thumb-loading" aria-label="图片发送中">
                <view class="cw-thumb-spinner" />
              </view>
            </view>
            <view v-for="name in userFiles(item)" :key="name" class="cw-user-file">
              <AppIcon name="file" :size="14" :stroke-width="1.9" tone="muted" />
              <text class="cw-user-file-name">{{ name }}</text>
            </view>
          </view>
          <view
            v-if="displayUserText(item)"
            class="cw-user-bubble"
            @longpress="emit('message-action', 'user', item)"
          >{{ displayUserText(item) }}</view>
          <text v-if="item.time !== undefined" class="cw-msg-time">{{ messageTimeOf(item.time) }}</text>
        </view>
        <view
          v-else-if="item.role === 'assistant' && (item.text || (item.imageRefs && item.imageRefs.length))"
          :id="messageElementId(item.key)"
          class="cw-assistant"
        >
          <view
            v-if="item.text"
            class="cw-assistant-bubble"
            @longpress="emit('message-action', 'assistant', item)"
          >
            <ChatMarkdown :text="item.text" />
          </view>
          <view v-if="item.imageRefs && item.imageRefs.length" class="cw-msg-images">
            <image
              v-for="ref in item.imageRefs"
              :key="ref.attachmentId"
              class="cw-msg-image"
              :src="imageData[ref.attachmentId] || ''"
              mode="widthFix"
              @load="onMediaSettled"
              @tap="emit('preview-image', ref)"
            />
          </view>
          <!-- 改动清单放在回复末尾、时间戳上面。 -->
          <ChatChangesCard
            v-if="isTurnEnd(index)"
            :changes="changesAt(index)"
            :session-id="sessionId"
            :reviewable="reviewable"
            @reject="emit('review-reject', $event)"
          />
          <text v-if="item.time !== undefined" class="cw-msg-time">{{ messageTimeOf(item.time) }}</text>
        </view>
        <view
          v-else-if="item.role === 'error'"
          :id="messageElementId(item.key)"
          class="cw-turn-error"
          role="status"
        >
          <view class="cw-turn-error-icon">
            <AppIcon name="alert" :size="16" :stroke-width="2" tone="red" />
          </view>
          <view class="cw-turn-error-copy">
            <view class="cw-turn-error-head">
              <text class="cw-turn-error-title">{{ errorTitleOf(item) }}</text>
              <text v-if="item.code" class="cw-turn-error-code">{{ item.code }}</text>
            </view>
            <text class="cw-turn-error-message">{{ item.text }}</text>
            <text v-if="item.time !== undefined" class="cw-msg-time">{{ messageTimeOf(item.time) }}</text>
          </view>
        </view>
      </template>

      <ChatRunPanel :run="runPanelAt(messages.length)" :image-src="imageData" />

      <view v-if="liveAssistant" class="cw-assistant">
        <view class="cw-assistant-bubble">
          <ChatMarkdown :text="liveAssistant" />
          <text v-if="liveStreaming" class="cw-stream-caret">▍</text>
        </view>
      </view>

      <view v-if="generating" class="cw-assistant">
        <view class="cw-typing">
          <view class="cw-typing-dot" />
          <view class="cw-typing-dot" />
          <view class="cw-typing-dot" />
          <text class="cw-typing-text">正在生成</text>
        </view>
      </view>

      <view id="chat-bottom" class="cw-bottom-anchor" />
    </scroll-view>

    <view v-if="showJump" class="cw-jump-bottom" role="button" aria-label="回到最新消息" @tap="scrollToBottom(true)">
      <AppIcon name="arrow-down" :size="17" :stroke-width="2.2" tone="primary" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cw-chat-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

.cw-scroll {
  flex: 1;
  min-height: 0;
  padding: 20rpx 24rpx 8rpx;
  box-sizing: border-box;
}

/* 长会话：离屏消息跳过布局与绘制（Chromium WebView 支持 content-visibility），
   滚动到附近时再渲染；不能虚拟列表时至少不让几百条消息一起参与排版。 */
.cw-user-row,
.cw-assistant,
.cw-turn-error {
  content-visibility: auto;
  contain-intrinsic-size: auto 120rpx;
}

/* 本轮失败/中止提示：时间线里的持久行，和桌面端 turn-error 对齐。 */
.cw-turn-error {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
  margin: 0 0 32rpx;
  padding: 16rpx 20rpx;
  border-radius: 16rpx;
  background: var(--red-soft);
  color: var(--ink-2);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.cw-turn-error-icon {
  flex: none;
  display: flex;
  align-items: center;
  height: 36rpx;
}

.cw-turn-error-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.cw-turn-error-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.cw-turn-error-title {
  color: var(--red);
  font-weight: 650;
}

.cw-turn-error-code {
  padding: 0 8rpx;
  border-radius: 6rpx;
  background: rgba(220, 38, 38, 0.08);
  color: var(--red);
  font-family: var(--mono);
  font-size: var(--text-xs);
  line-height: 1.5;
}

.cw-turn-error-message {
  color: var(--ink-2);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.cw-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 120rpx 48rpx;
}

.cw-empty-inline {
  min-height: 60vh;
}

.cw-empty-mark {
  width: 100rpx;
  height: 100rpx;
  border-radius: 30rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-soft);
}

.cw-empty-title {
  color: var(--ink);
  font-size: var(--text-lg);
  font-weight: 650;
}

.cw-empty-text {
  max-width: 520rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
  text-align: center;
}

.cw-history-more {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 64rpx;
  margin-bottom: 10rpx;
  color: var(--primary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.cw-history-more:active {
  opacity: 0.7;
}

.cw-bottom-anchor {
  height: 24rpx;
}

.cw-jump-bottom {
  position: absolute;
  right: 24rpx;
  bottom: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  border: 1rpx solid var(--line);
  border-radius: 50%;
  background: var(--surface-translucent);
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.14);
}

/* 流式正文末尾的光标，告诉用户这段还在增长。 */
.cw-stream-caret {
  display: inline-block;
  margin-left: 2rpx;
  color: var(--primary);
  animation: cw-caret-blink 1s steps(2, start) infinite;
}

@keyframes cw-caret-blink {
  to {
    visibility: hidden;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cw-stream-caret {
    animation: none;
  }
}
</style>
