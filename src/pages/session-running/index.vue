<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import { useSession } from '@/stores/session'

const session = useSession()
const toolOpen = ref(true)
const stopped = ref(false)
const elapsed = ref(72)

const timer = setInterval(() => {
  if (!stopped.value) elapsed.value += 1
}, 1000)

const runTime = computed(() => {
  const minutes = Math.floor(elapsed.value / 60)
  const seconds = elapsed.value % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
})

onShow(() => {
  if (!session.signedIn) uni.reLaunch({ url: '/pages/login/index' })
})

onUnmounted(() => clearInterval(timer))

function back(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function stop(): void {
  if (stopped.value) return
  stopped.value = true
  toolOpen.value = false
  uni.showToast({ title: '已停止运行', icon: 'none' })
}

function send(text: string): void {
  uni.showToast({ title: `已发送：${text.slice(0, 8)}…`, icon: 'none' })
}

function more(): void {
  uni.showActionSheet({
    itemList: ['回答问题', '查看普通会话'],
    success: (res) => {
      if (res.tapIndex === 0) uni.navigateTo({ url: '/pages/question/index' })
      if (res.tapIndex === 1) uni.navigateTo({ url: '/pages/session/index' })
    },
  })
}
</script>

<template>
  <view class="pw-screen cw-chat-screen">
    <AppStatusBar />
    <ChatHeader
      title="给远程网关补设备鉴权"
      subtitle="公司电脑 · person-workbench"
      @back="back"
      @device="openDevice"
      @more="more"
    />

    <view class="cw-scroll">
      <text class="cw-date">今天 14:18</text>

      <view class="cw-user-row">
        <view class="cw-user-bubble">先复核设备配对链路：refresh token 轮换之后，旧 token 是不是还能继续用。</view>
      </view>

      <view class="cw-assistant">
        <text>我先看设备注册和 token 轮换的入口，确认旧 token 是在哪一层被放行的。</text>
      </view>

      <view class="cw-tools">
        <view class="cw-tool">
          <view class="cw-tool-head">
            <view class="cw-tool-icon"><AppIcon name="file" :size="14" tone="muted" /></view>
            <text class="cw-tool-name">读取 lib/auth/device-token.ts</text>
            <view class="cw-tool-status"><AppIcon name="check" :size="13" :stroke-width="2" tone="green" /></view>
          </view>
        </view>

        <view class="cw-tool">
          <view class="cw-tool-head">
            <view class="cw-tool-icon"><AppIcon name="search" :size="14" tone="muted" /></view>
            <text class="cw-tool-name">搜索 refreshToken.rotate</text>
            <text class="cw-tool-status">12 处</text>
          </view>
        </view>

        <view class="cw-tool" :class="{ 'is-open': toolOpen }">
          <view class="cw-tool-head" role="button" @tap="toolOpen = !toolOpen">
            <view class="cw-tool-icon"><AppIcon name="terminal" :size="14" tone="muted" /></view>
            <text class="cw-tool-name">运行 npm test -- device-auth</text>
            <view class="cw-tool-status" :class="{ 'is-running': !stopped }">
              <view v-if="!stopped" class="cw-spinner cw-spinner-sm" />
              <text>{{ stopped ? '已停止' : '运行中' }}</text>
            </view>
            <AppIcon name="chevron-down" :size="14" :stroke-width="1.8" tone="faint" />
          </view>
          <view v-if="toolOpen" class="cw-tool-body">
            <pre class="cw-tool-output">$ npm test -- device-auth

✓ rejects expired token
✓ rotates refresh token
⠙ concurrent rotation</pre>
          </view>
        </view>
      </view>

      <view class="cw-assistant">
        <text>
          <text class="cw-code-inline">rotate()</text>
          先写新 token 再撤销旧 token。并发时旧 token 可能在新 token 落库前通过校验；下一步补原子替换。
          <text v-if="!stopped" class="cw-caret" />
        </text>
      </view>
    </view>

    <view class="cw-run-status">
      <view v-if="!stopped" class="cw-spinner" />
      <text>{{ stopped ? '已停止' : '正在运行' }}</text>
      <text class="cw-run-time">{{ runTime }}</text>
    </view>

    <ChatComposer
      running
      placeholder="运行中，可继续输入…"
      model="DeepSeek V4"
      @stop="stop"
      @send="send"
    />
  </view>
</template>
