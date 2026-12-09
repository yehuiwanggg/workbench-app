<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatComposer from '@/components/ChatComposer.vue'
import ChatHeader from '@/components/ChatHeader.vue'
import { useSession } from '@/stores/session'

const session = useSession()
const decision = ref<'' | 'reject' | 'allow' | 'always'>('')

const labels = {
  reject: '已拒绝',
  allow: '已允许一次',
  always: '已始终允许',
}

onShow(() => {
  if (!session.signedIn) uni.reLaunch({ url: '/pages/login/index' })
})

function back(): void {
  uni.reLaunch({ url: '/pages/sessions/index' })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function approve(value: 'reject' | 'allow' | 'always'): void {
  decision.value = value
  uni.showToast({ title: labels[value], icon: 'none' })
}

function send(text: string): void {
  uni.showToast({ title: `已发送：${text.slice(0, 8)}…`, icon: 'none' })
}

function more(): void {
  uni.showActionSheet({
    itemList: ['回答问题', '查看运行中会话'],
    success: (res) => {
      if (res.tapIndex === 0) uni.navigateTo({ url: '/pages/question/index' })
      if (res.tapIndex === 1) uni.navigateTo({ url: '/pages/session-running/index' })
    },
  })
}
</script>

<template>
  <view class="pw-screen cw-chat-screen">
    <AppStatusBar />
    <ChatHeader
      title="检查报修单滑动弹窗"
      subtitle="公司电脑 · yurun-zc-app"
      @back="back"
      @device="openDevice"
      @more="more"
    />

    <view class="cw-scroll">
      <text class="cw-date">今天 14:02</text>

      <view class="cw-user-row">
        <view class="cw-user-bubble">报修单列表左滑删除时，第二次滑动弹窗会叠在一起，帮我看下。</view>
      </view>

      <view class="cw-assistant">
        <text>
          我先看了左滑删除的手势链，问题像是第二次
          <text class="cw-code-inline">openSwipe</text>
          时没有先关闭上一个弹窗。
        </text>
        <text style="display: block; margin-top: 20rpx">要复现的话，需要在本机把前端开发服务跑起来。</text>
      </view>
    </view>

    <view class="cw-approval-seat">
      <view class="cw-approval-card">
        <view class="cw-approval-strip">
          <view class="cw-state-dot" />
          <text>{{ decision ? labels[decision] : '等待审批' }}</text>
        </view>
        <view class="cw-approval-body">
          <text class="cw-approval-title">运行开发服务，复现滑动问题</text>
          <text class="cw-approval-desc">应用会占用 5173 端口，并在本机启动 Vite。</text>
          <text class="cw-command">npm run dev -- --host 127.0.0.1</text>
        </view>
        <view v-if="!decision" class="cw-approval-actions">
          <view class="cw-dsh-btn is-outline" role="button" @tap="approve('reject')">拒绝</view>
          <view class="cw-dsh-btn is-outline" role="button" @tap="approve('allow')">允许一次</view>
          <view class="cw-dsh-btn is-primary" role="button" @tap="approve('always')">始终允许</view>
        </view>
        <view v-else class="cw-approval-resolved">{{ labels[decision] }} · 14:04</view>
      </view>
    </view>

    <ChatComposer model="DeepSeek V4" @send="send" />
  </view>
</template>
