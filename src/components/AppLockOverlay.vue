<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { syncAppLockState, useAppLock } from '@/services/app-lock'
import { signOut } from '@/stores/session'
import { normalizePin } from '@/utils/app-lock'

/**
 * 全屏应用锁：盖在当前页面上，解锁前不能操作会话内容。
 * 挂在 Shell 和会话详情页的根节点里，跟随页面主题。
 */
const { locked, settings, verifyPin, verifyBiometric, unlock } = useAppLock()
const pin = ref('')
const error = ref('')
const busy = ref(false)

onMounted(() => {
  syncAppLockState()
})

function submitPin(): void {
  if (busy.value) return
  error.value = ''
  const value = normalizePin(pin.value)
  if (!verifyPin(value)) {
    error.value = '密码不正确，请重试'
    pin.value = ''
    return
  }
  pin.value = ''
  unlock()
}

async function biometricUnlock(): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const ok = await verifyBiometric()
    if (ok) unlock()
    else error.value = '指纹验证未通过，可改用密码'
  } finally {
    busy.value = false
  }
}

function logout(): void {
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新登录，应用锁设置会保留。',
    confirmText: '退出',
    confirmColor: '#dc2626',
    success: async (result) => {
      if (!result.confirm) return
      unlock()
      await signOut()
      uni.reLaunch({ url: '/pages/login/index' })
    },
  })
}
</script>

<template>
  <view v-if="locked" class="lock-mask" role="dialog" aria-label="应用已锁定">
    <view class="lock-card">
      <view class="lock-mark"><AppIcon name="lock" :size="28" :stroke-width="2" tone="primary" /></view>
      <text class="lock-title">Workbench 已锁定</text>
      <text class="lock-sub">输入应用锁密码继续</text>
      <input
        v-model="pin"
        class="lock-input"
        type="number"
        password
        :maxlength="6"
        placeholder="4-6 位数字密码"
        confirm-type="done"
        @confirm="submitPin"
      />
      <text v-if="error" class="lock-error">{{ error }}</text>
      <view class="pw-btn is-primary lock-btn" role="button" @tap="submitPin">解锁</view>
      <view
        v-if="settings?.biometric"
        class="pw-btn is-ghost lock-btn"
        role="button"
        @tap="biometricUnlock"
      >
        指纹解锁
      </view>
      <text class="lock-logout" role="button" @tap="logout">退出登录</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.lock-mask {
  position: fixed;
  inset: 0;
  z-index: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  background:
    radial-gradient(120% 46% at 50% -10%, rgba(22, 119, 255, 0.12), transparent 64%),
    var(--bg);
}

.lock-card {
  width: 100%;
  max-width: 600rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 48rpx 36rpx 36rpx;
  border: 1rpx solid var(--line);
  border-radius: 36rpx;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.lock-mark {
  width: 104rpx;
  height: 104rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 32rpx;
  background: var(--primary-soft);
}

.lock-title {
  color: var(--ink);
  font-size: var(--text-lg);
  font-weight: 650;
}

.lock-sub {
  color: var(--muted);
  font-size: var(--text-sm);
}

.lock-input {
  width: 100%;
  height: 92rpx;
  margin-top: 12rpx;
  padding: 0 28rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 24rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-lg);
  letter-spacing: 12rpx;
  text-align: center;
}

.lock-error {
  color: var(--red);
  font-size: var(--text-xs);
}

.lock-btn {
  width: 100%;
  margin-top: 4rpx;
}

.lock-logout {
  margin-top: 8rpx;
  padding: 8rpx 16rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}
</style>
