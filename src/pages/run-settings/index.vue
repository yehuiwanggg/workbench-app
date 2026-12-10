<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import AppStatusBar from '@/components/AppStatusBar.vue'

function back(): void {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/session/index' }),
  })
}

function openDevice(): void {
  uni.navigateTo({ url: '/pages/device/index' })
}

function toast(title: string): void {
  uni.showToast({ title, icon: 'none' })
}
</script>

<template>
  <view class="pw-screen cw-sheet-screen">
    <AppStatusBar />
    <view class="cw-sheet-bg" aria-hidden="true">
      <view class="cw-fake-head">
        <view class="cw-fake-circle" />
        <view class="cw-fake-lines">
          <view class="cw-skeleton-line" style="width: 296rpx" />
          <view class="cw-skeleton-line" style="width: 184rpx; margin-top: 16rpx" />
        </view>
      </view>
      <view class="cw-fake-body">
        <view class="cw-skeleton-line" style="width: 76%; margin-left: auto" />
        <view class="cw-skeleton-line" style="width: 88%; margin-top: 48rpx" />
        <view class="cw-skeleton-line" style="width: 62%; margin-top: 16rpx" />
        <view class="cw-fake-card" />
      </view>
    </view>
    <view class="cw-sheet-scrim" aria-hidden="true" />

    <view class="cw-sheet">
      <view class="cw-sheet-grab" />
      <view class="cw-sheet-head">
        <text>任务运行设置</text>
        <view class="pw-icon-btn" role="button" aria-label="关闭" @tap="back">
          <AppIcon name="x" :size="20" :stroke-width="2" tone="ink2" />
        </view>
      </view>

      <view class="cw-sheet-row" role="button" @tap="openDevice">
        <text class="cw-sheet-label">设备</text>
        <view class="cw-sheet-value">
          <view class="pw-online-dot" style="width: 12rpx; height: 12rpx" />
          <text>公司电脑</text>
        </view>
        <AppIcon name="chevron-right" :size="16" tone="faint" />
      </view>
      <view class="cw-sheet-row" role="button" @tap="toast('分组：yurun-zc-app')">
        <text class="cw-sheet-label">分组</text>
        <text class="cw-sheet-value">yurun-zc-app</text>
        <AppIcon name="chevron-right" :size="16" tone="faint" />
      </view>
      <view class="cw-sheet-row" role="button" @tap="toast('权限模式：默认权限')">
        <text class="cw-sheet-label">权限模式</text>
        <text class="cw-sheet-value">默认权限</text>
        <AppIcon name="chevron-right" :size="16" tone="faint" />
      </view>
      <view class="cw-sheet-row" role="button" @tap="toast('模型：DeepSeek V4')">
        <text class="cw-sheet-label">模型</text>
        <text class="cw-sheet-value">DeepSeek V4</text>
        <AppIcon name="chevron-right" :size="16" tone="faint" />
      </view>

      <view class="pw-btn is-primary is-block" style="margin-top: 32rpx" role="button" @tap="back">
        <text>完成</text>
      </view>
    </view>
  </view>
</template>
