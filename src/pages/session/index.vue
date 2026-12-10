<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import {
  cancelGatewaySession,
  getGatewayHealth,
  getGatewaySessionState,
  listGatewaySessions,
  promptGatewaySession,
  readGatewayTimeline,
  type GatewayTimelineItem,
} from '@/api/gateway'
import { loadPairing } from '@/services/device-identity'
import { workbenchLabel } from '@/services/workbench-alias'
import { useSession } from '@/stores/session'

interface ChatItem {
  key: string
  role: 'user' | 'assistant' | 'note'
  text: string
}

const session = useSession()
const sessionId = ref('')
const title = ref('会话')
const subtitle = ref('本机工作台')
const messages = ref<ChatItem[]>([])
const cursor = ref<number | null>(null)
const running = ref(false)
const loading = ref(true)
const sending = ref(false)
const error = ref('')
const anchor = ref('')

let loaded = false
let polling = false
let pollTimer: ReturnType<typeof setInterval> | null = null

const model = computed(() => 'DeepSeek V4')

onLoad((query) => {
  const raw = query as Record<string, string | undefined> | undefined
  sessionId.value = String(raw?.id ?? '')
  if (sessionId.value === '') {
    error.value = '缺少会话 id'
    loading.value = false
    return
  }
  void load()
})

onShow(() => {
  if (!session.signedIn) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (loaded) {
    void refresh()
    startPolling()
  }
})

onHide(stopPolling)
onUnload(stopPolling)

function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || '本机'
}

function toChatItems(items: GatewayTimelineItem[]): ChatItem[] {
  const result: ChatItem[] = []
  items.forEach((item, index) => {
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (text === '') return
    const key = `${item.seq ?? index}-${item.kind}`
    if (item.kind === 'user' || item.kind === 'assistant') {
      result.push({ key, role: item.kind, text })
      return
    }
    if (item.kind === 'approval') {
      result.push({ key, role: 'note', text: `等待桌面端审批：${text}` })
    }
  })
  return result
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [state, timeline, meta] = await Promise.all([
      getGatewaySessionState(sessionId.value),
      readGatewayTimeline(sessionId.value),
      Promise.all([getGatewayHealth(), listGatewaySessions()]).catch(() => null),
    ])
    messages.value = toChatItems(timeline.items)
    cursor.value = timeline.cursor ?? state.cursor
    running.value = state.running
    if (meta) {
      const [health, sessions] = meta
      const summary = sessions.find((item) => item.id === sessionId.value)
      title.value = summary?.title || '新会话'
      subtitle.value = `${workbenchLabel(
      health.workbench.id,
      health.workbench.name,
      loadPairing()?.workbenchId ?? '',
    )} · ${projectName(summary?.cwd || '')}`
    }
    loaded = true
    await scrollToBottom()
    startPolling()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '读取会话失败'
  } finally {
    loading.value = false
  }
}

async function refresh(force = false): Promise<void> {
  if (!loaded || polling) return
  polling = true
  try {
    const state = await getGatewaySessionState(sessionId.value)
    const changed = force || state.cursor !== cursor.value
    if (changed) {
      const timeline = await readGatewayTimeline(sessionId.value)
      messages.value = toChatItems(timeline.items)
      cursor.value = timeline.cursor ?? state.cursor
      await scrollToBottom()
    }
    running.value = state.running
  } catch {
    // 轮询失败保持上一帧内容，不打断阅读。
  } finally {
    polling = false
  }
}

function startPolling(): void {
  stopPolling()
  pollTimer = setInterval(() => void refresh(), 2000)
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

/**
 * 连续的多条 assistant 事件其实是同一轮回复被切成了多段，
 * 只在第一段挂一次说话人标记，避免每条都重复头像和名字。
 */
function startsAssistantRun(index: number): boolean {
  const prev = messages.value[index - 1]
  return !prev || prev.role !== 'assistant'
}

async function scrollToBottom(): Promise<void> {
  anchor.value = ''
  await nextTick()
  anchor.value = 'chat-bottom'
}

async function send(text: string): Promise<void> {
  if (sending.value) return
  sending.value = true
  const optimistic: ChatItem = { key: `local-${Date.now()}`, role: 'user', text }
  messages.value = [...messages.value, optimistic]
  await scrollToBottom()
  try {
    await promptGatewaySession(sessionId.value, text)
    await new Promise((resolve) => setTimeout(resolve, 280))
    await refresh(true)
  } catch (cause) {
    messages.value = messages.value.filter((item) => item.key !== optimistic.key)
    uni.showToast({ title: cause instanceof Error ? cause.message : '发送失败', icon: 'none' })
  } finally {
    sending.value = false
  }
}

async function stop(): Promise<void> {
  try {
    await cancelGatewaySession(sessionId.value)
    await refresh(true)
  } catch (cause) {
    uni.showToast({ title: cause instanceof Error ? cause.message : '停止失败', icon: 'none' })
  }
}

function back(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function more(): void {
  uni.showActionSheet({
    itemList: ['刷新会话', '回到会话列表'],
    success: (res) => {
      if (res.tapIndex === 0) void refresh(true)
      if (res.tapIndex === 1) back()
    },
  })
}
</script>

<template>
  <view class="pw-screen cw-chat-screen">
    <AppStatusBar />
    <ChatHeader
      :title="title"
      :subtitle="subtitle"
      :online="true"
      @back="back"
      @device="openDevice"
      @more="more"
    />

    <view v-if="loading" class="cw-empty">正在读取会话…</view>
    <view v-else-if="error" class="cw-empty">
      <text>{{ error }}</text>
      <view class="pw-btn is-ghost is-block" style="margin-top: 24rpx" role="button" @tap="load">重试</view>
    </view>
    <scroll-view v-else class="cw-scroll" scroll-y :scroll-into-view="anchor">
      <view v-if="messages.length === 0" class="cw-empty">还没有消息</view>
      <template v-for="(item, index) in messages" :key="item.key">
        <view v-if="item.role === 'user'" class="cw-user-row">
          <view class="cw-user-bubble">{{ item.text }}</view>
        </view>
        <view v-else-if="item.role === 'assistant'" class="cw-assistant">
          <view v-if="startsAssistantRun(index)" class="cw-assistant-label">
            <view class="cw-assistant-mark">
              <AppIcon name="sparkle" :size="12" :stroke-width="2" tone="green" />
            </view>
            <text>{{ model }}</text>
          </view>
          <text class="cw-assistant-text">{{ item.text }}</text>
        </view>
        <view v-else class="cw-system-note">{{ item.text }}</view>
      </template>
      <view id="chat-bottom" style="height: 2rpx" />
    </scroll-view>

    <ChatComposer :running="running || sending" :model="model" @send="send" @stop="stop" />
  </view>
</template>
