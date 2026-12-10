<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'
import ChatHeader from '@/components/ChatHeader.vue'

const selected = ref(0)
const custom = ref('')

const options = [
  {
    title: '先关闭旧弹窗，再打开新的',
    desc: '保持现有手势链，改动最小',
    badge: '推荐',
  },
  {
    title: '保留两个弹窗，允许叠层',
    desc: '需要补 z-index 和点击穿透',
  },
  {
    title: '关闭旧弹窗，同时加防抖',
    desc: '两条改动一起做，避免再次触发',
  },
]

const canNext = computed(() => selected.value >= 0 || custom.value.trim().length > 0)

function back(): void {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/session/index' }),
  })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function choose(index: number): void {
  selected.value = index
  custom.value = ''
}

function onCustomInput(event: Event): void {
  const value = (event as unknown as { detail: { value: string } }).detail.value
  custom.value = value
  if (custom.value.trim()) selected.value = -1
}

function next(): void {
  if (!canNext.value) return
  const answer = selected.value >= 0 ? options[selected.value].title : custom.value.trim()
  uni.showToast({ title: `回答已发送：${answer.slice(0, 10)}…`, icon: 'none' })
  setTimeout(() => {
    uni.navigateBack({
      fail: () => uni.reLaunch({ url: '/pages/session/index' }),
    })
  }, 700)
}

function skip(): void {
  uni.showToast({ title: '已跳过这题', icon: 'none' })
}

function minimize(): void {
  uni.showToast({ title: '已收起问题卡片', icon: 'none' })
}

function closeQuestion(): void {
  uni.showToast({ title: '已放弃整组问题', icon: 'none' })
}

function pagerNext(): void {
  uni.showToast({ title: '第 2 题（原型只做 1 题）', icon: 'none' })
}

function more(): void {
  uni.showToast({ title: '会话操作', icon: 'none' })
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
        <text style="display: block; margin-top: 20rpx">复现前需要你定一下旧弹窗的处理方式。</text>
      </view>
    </view>

    <view class="cw-question-seat">
      <view class="cw-qcard">
        <view class="cw-qhead">
          <view class="cw-qheading">
            <text class="cw-qeyebrow">需要你确认</text>
            <text class="cw-qtitle">第二次左滑时，旧弹窗应该怎么处理？</text>
          </view>
          <view class="cw-qhead-actions">
            <view class="cw-qicon" role="button" aria-label="收起问题" @tap="minimize">
              <AppIcon name="chevron-down" :size="16" tone="muted" />
            </view>
            <view class="cw-qicon" role="button" aria-label="放弃问题" @tap="closeQuestion">
              <AppIcon name="x" :size="16" :stroke-width="2" tone="ink2" />
            </view>
          </view>
        </view>

        <view class="cw-qbody">
          <view class="cw-qoptions">
            <view
              v-for="(option, index) in options"
              :key="option.title"
              class="cw-qoption"
              :class="{ 'is-selected': selected === index }"
              role="radio"
              :aria-checked="selected === index"
              @tap="choose(index)"
            >
              <text class="cw-qnumber">{{ index + 1 }}</text>
              <view class="cw-qcopy">
                <view class="cw-qline">
                  <text class="cw-qlabel">{{ option.title }}</text>
                  <text v-if="option.badge" class="cw-qbadge">{{ option.badge }}</text>
                </view>
                <text class="cw-qdesc">{{ option.desc }}</text>
              </view>
            </view>

            <view class="cw-custom-row">
              <view class="cw-custom-icon"><AppIcon name="plus" :size="13" :stroke-width="2" tone="green" /></view>
              <input
                class="cw-custom-input"
                type="text"
                placeholder="输入你的答案"
                placeholder-class="cw-custom-placeholder"
                :value="custom"
                @input="onCustomInput"
              />
            </view>
          </view>
        </view>

        <view class="cw-qfooter">
          <view class="cw-pager">
            <view class="cw-qicon" role="button" aria-label="上一题">
              <AppIcon name="chevron-left" :size="16" tone="ink2" />
            </view>
            <text class="cw-progress">1 / 2</text>
            <view class="cw-qicon" role="button" aria-label="下一题" @tap="pagerNext">
              <AppIcon name="chevron-right" :size="16" tone="ink2" />
            </view>
          </view>
          <view class="cw-qactions">
            <view class="cw-dsh-btn is-outline" role="button" @tap="skip">跳过</view>
            <view class="cw-dsh-btn is-primary" :class="{ 'is-disabled': !canNext }" role="button" @tap="next">下一题</view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.cw-custom-placeholder {
  color: #6f747a;
}
</style>
