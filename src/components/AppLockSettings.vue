<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useAppLock } from '@/services/app-lock'
import { isValidPin, normalizePin } from '@/utils/app-lock'

/** 「我的」里的应用锁设置：开关、指纹解锁、设置/关闭密码。 */
const { settings, enable, disable, verifyPin, setBiometric, biometricAvailable } = useAppLock()
const mode = ref<'' | 'enable' | 'disable'>('')
const pin = ref('')
const confirmPin = ref('')
const error = ref('')
const busy = ref(false)

function open(): void {
  mode.value = settings.value?.enabled ? 'disable' : 'enable'
  pin.value = ''
  confirmPin.value = ''
  error.value = ''
}

function close(): void {
  mode.value = ''
  pin.value = ''
  confirmPin.value = ''
  error.value = ''
}

function submit(): void {
  const value = normalizePin(pin.value)
  if (mode.value === 'enable') {
    if (!isValidPin(value)) {
      error.value = '请输入 4-6 位数字密码'
      return
    }
    if (value !== normalizePin(confirmPin.value)) {
      error.value = '两次输入不一致'
      return
    }
    enable(value, false)
    close()
    uni.showToast({ title: '应用锁已开启', icon: 'none' })
    return
  }
  if (!verifyPin(value)) {
    error.value = '密码不正确'
    pin.value = ''
    return
  }
  disable()
  close()
  uni.showToast({ title: '应用锁已关闭', icon: 'none' })
}

async function toggleBiometric(): Promise<void> {
  const current = settings.value
  if (current === null || busy.value) return
  if (current.biometric) {
    setBiometric(false)
    uni.showToast({ title: '已关闭指纹解锁', icon: 'none' })
    return
  }
  busy.value = true
  try {
    const available = await biometricAvailable()
    if (!available) {
      uni.showToast({ title: '本机未录入指纹或暂不支持', icon: 'none' })
      return
    }
    setBiometric(true)
    uni.showToast({ title: '已开启指纹解锁', icon: 'none' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <view class="lock-settings">
    <view class="pw-row" role="button" @tap="open">
      <view class="pw-row-icon"><AppIcon name="lock" :size="20" tone="primary" /></view>
      <view class="pw-row-main"><text class="pw-row-title">应用锁</text></view>
      <text class="pw-row-value">{{ settings?.enabled ? '已开启' : '未开启' }}</text>
      <AppIcon name="chevron-right" :size="15" tone="faint" />
    </view>
    <view v-if="settings?.enabled" class="pw-row" role="button" @tap="toggleBiometric">
      <view class="pw-row-icon"><AppIcon name="key" :size="20" tone="primary" /></view>
      <view class="pw-row-main"><text class="pw-row-title">指纹解锁</text></view>
      <text class="pw-row-value">{{ settings.biometric ? '已开启' : '未开启' }}</text>
      <AppIcon name="chevron-right" :size="15" tone="faint" />
    </view>

    <view v-if="mode !== ''" class="lock-dialog-mask" @tap="close">
      <view class="lock-dialog" @tap.stop>
        <text class="lock-dialog-title">{{ mode === 'enable' ? '开启应用锁' : '关闭应用锁' }}</text>
        <text class="lock-dialog-sub">
          {{ mode === 'enable'
            ? '设置 4-6 位数字密码。应用启动或退到后台超过 30 秒后需要解锁。'
            : '输入当前应用锁密码后关闭。' }}
        </text>
        <input
          v-model="pin"
          class="lock-dialog-input"
          type="number"
          password
          :maxlength="6"
          :placeholder="mode === 'enable' ? '新密码（4-6 位数字）' : '当前密码'"
        />
        <input
          v-if="mode === 'enable'"
          v-model="confirmPin"
          class="lock-dialog-input"
          type="number"
          password
          :maxlength="6"
          placeholder="再输一次"
        />
        <text v-if="error" class="lock-dialog-error">{{ error }}</text>
        <view class="lock-dialog-actions">
          <view class="pw-btn is-ghost lock-dialog-btn" role="button" @tap="close">取消</view>
          <view class="pw-btn is-primary lock-dialog-btn" role="button" @tap="submit">
            {{ mode === 'enable' ? '开启' : '关闭' }}
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.lock-dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  background: rgba(2, 6, 23, 0.45);
}

.lock-dialog {
  width: 100%;
  max-width: 620rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 36rpx 32rpx 28rpx;
  border-radius: 32rpx;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.lock-dialog-title {
  color: var(--ink);
  font-size: var(--text-lg);
  font-weight: 650;
}

.lock-dialog-sub {
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.lock-dialog-input {
  width: 100%;
  height: 88rpx;
  padding: 0 24rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 22rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
  letter-spacing: 6rpx;
}

.lock-dialog-error {
  color: var(--red);
  font-size: var(--text-xs);
}

.lock-dialog-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 8rpx;
}

.lock-dialog-btn {
  flex: 1;
  min-height: 84rpx;
  font-size: var(--text-base);
}
</style>
