<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import AppStatusBar from '@/components/AppStatusBar.vue'
import AppUpdateProgress from '@/components/AppUpdateProgress.vue'
import { ApiError } from '@/api/http'
import { detectDeviceName } from '@/services/device-identity'
import { getAppVersion } from '@/services/app-update'
import { signIn, signUp, useSession } from '@/stores/session'
import { currentBinding } from '@/services/bindings'
import { useAppearance } from '@/services/appearance'

const session = useSession()
const { themeClass, fontClass } = useAppearance()
const appVersion = getAppVersion()
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const displayName = ref('')
const busy = ref(false)
const error = ref('')

const isRegister = computed(() => mode.value === 'register')

const HOME_URL = '/pages/shell/index'

/** 还没有任何绑定时落到「工作台」页，登录后可以直接恢复账号下的工作台。 */
function homeUrl(): string {
  return currentBinding() ? HOME_URL : `${HOME_URL}?tab=workbenches`
}
let navigatingHome = false

/**
 * 登录成功后的统一入口。App 端在软键盘收起/页面事件尚未结束时直接 reLaunch
 * 偶发被忽略，这里让当前事件先结束，再用 redirectTo 兜底，确保一定离开登录页。
 */
function openHome(): void {
  if (navigatingHome) return
  navigatingHome = true
  setTimeout(() => {
    let settled = false
    const fallback = (): void => {
      if (settled) return
      settled = true
      uni.redirectTo({
        url: homeUrl(),
        success: () => {
          navigatingHome = false
        },
        fail: () => {
          navigatingHome = false
          busy.value = false
          error.value = '登录成功，但首页打开失败，请重试'
        },
      })
    }
    uni.reLaunch({
      url: homeUrl(),
      success: () => {
        // 页面销毁后模块仍在内存里，复位标记才能在退出登录后再次跳转。
        settled = true
        navigatingHome = false
      },
      fail: fallback,
    })
    // 少数 App 基座不回调 fail 也不真正销毁登录页，留一个短看门狗兜底。
    setTimeout(() => {
      if (!settled) fallback()
    }, 600)
  }, 80)
}

onShow(() => {
  if (session.signedIn) openHome()
})

onUnload(() => {
  navigatingHome = false
})

function toggleMode(next: 'login' | 'register'): void {
  mode.value = next
  error.value = ''
}

function showError(value: unknown): void {
  // 登录失败只给统一提示，不暴露账号是否存在；400 和 401 都按账号密码错误处理，网络错误仍保留原因。
  if (value instanceof ApiError && (value.statusCode === 400 || value.statusCode === 401)) {
    error.value = '请输入正确的用户名和密码'
    return
  }
  error.value =
    value instanceof ApiError || value instanceof Error ? value.message : '操作失败，请稍后再试'
}

/** 账号或密码格式不合法时统一提示，避免用户被具体规则文案打断。 */
function validateForm(): string {
  const name = username.value.trim()
  const validName = name.length >= 3 && name.length <= 32 && /^[a-zA-Z0-9._-]+$/.test(name)
  const validPassword = password.value.length >= 8 && password.value.length <= 128
  if (!validName || !validPassword) return '请输入正确的用户名和密码'
  if (isRegister.value && !displayName.value.trim()) return '请输入显示名称'
  return ''
}

async function submit(): Promise<void> {
  if (busy.value) return
  const invalid = validateForm()
  if (invalid) {
    error.value = invalid
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (isRegister.value) {
      await signUp({
        username: username.value,
        password: password.value,
        displayName: displayName.value,
        deviceLabel: detectDeviceName(),
      })
    } else {
      await signIn(username.value, password.value, detectDeviceName())
    }
    openHome()
  } catch (value) {
    showError(value)
  } finally {
    // 已经触发跳转时保持按钮忙碌态，避免 80ms 过渡窗口里被重复点击。
    if (!navigatingHome) busy.value = false
  }
}
</script>

<template>
  <view class="pw-screen login-screen" :class="[themeClass, fontClass]">
    <AppStatusBar />
    <view class="login-scroll">
      <view class="brand">
        <view class="brand-mark"><text class="brand-letter">W</text></view>
        <text class="brand-name">Workbench</text>
      </view>

      <view class="hero">
        <text class="hero-title">连接你的工作台</text>
        <text class="hero-sub">在手机上继续桌面端的会话与任务</text>
      </view>

      <view class="auth-card">
        <view class="seg">
          <view
            class="seg-item"
            :class="{ 'is-active': mode === 'login' }"
            role="button"
            @tap="toggleMode('login')"
          >
            登录
          </view>
          <view
            class="seg-item"
            :class="{ 'is-active': mode === 'register' }"
            role="button"
            @tap="toggleMode('register')"
          >
            注册
          </view>
        </view>

        <view v-if="isRegister" class="field">
          <text class="field-label">显示名称</text>
          <input
            v-model="displayName"
            class="login-input"
            placeholder="例如：老王的手机"
            placeholder-class="login-placeholder"
            maxlength="32"
            @input="error = ''"
          />
        </view>

        <view class="field">
          <text class="field-label">用户名</text>
          <input
            v-model="username"
            class="login-input"
            :placeholder="isRegister ? '设置用户名（字母、数字、点或下划线）' : '请输入用户名'"
            placeholder-class="login-placeholder"
            maxlength="32"
            :adjust-position="true"
            @input="error = ''"
          />
        </view>

        <view class="field field-password">
          <text class="field-label">密码</text>
          <input
            v-model="password"
            class="login-input"
            password
            :placeholder="isRegister ? '设置密码（至少 8 位）' : '请输入密码'"
            placeholder-class="login-placeholder"
            maxlength="128"
            @input="error = ''"
            @confirm="submit"
          />
          <view v-if="error" class="login-error">
            <text class="login-error-text">{{ error }}</text>
          </view>
        </view>

        <button
          class="login-submit"
          :class="{ 'is-idle': busy }"
          :disabled="busy"
          :loading="busy"
          @tap="submit"
        >
          {{ busy ? '请稍候…' : isRegister ? '注册并登录' : '登录' }}
        </button>
      </view>

      <text class="login-foot">Workbench for Mobile · {{ appVersion.versionName }}</text>
    </view>
    <AppUpdateProgress />
  </view>
</template>

<style scoped lang="scss">
.login-screen {
  overflow: hidden;
}

.login-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 0 40rpx calc(48rpx + env(safe-area-inset-bottom));
}

.brand {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 24rpx;
}

.brand-mark {
  width: 60rpx;
  height: 60rpx;
  border-radius: 18rpx;
  background: linear-gradient(135deg, #0b5fdd, #1e70ee);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 20rpx var(--primary-glow);
}

.brand-letter {
  color: #ffffff;
  font-size: var(--text-xs);
  font-weight: 700;
  line-height: 1;
}

.brand-name {
  font-size: var(--text-lg);
  font-weight: 650;
  letter-spacing: 0.01em;
}

.hero {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin: 84rpx 0 40rpx;
}

.hero-title {
  font-size: var(--text-xl);
  line-height: 1.25;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.hero-sub {
  color: var(--muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.auth-card {
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  padding: 32rpx 28rpx 36rpx;
  border: 1rpx solid var(--line);
  border-radius: 36rpx;
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

.seg {
  display: flex;
  padding: 6rpx;
  border-radius: 999rpx;
  background: var(--surface-3);
}

.seg-item {
  flex: 1;
  height: 68rpx;
  line-height: 68rpx;
  text-align: center;
  border-radius: 999rpx;
  color: var(--muted);
  font-size: var(--text-sm);
  font-weight: 550;
  transition: background-color 180ms, color 180ms, box-shadow 180ms;
}

.seg-item.is-active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 650;
  box-shadow: 0 2rpx 8rpx rgba(15, 23, 42, 0.08);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.field-label {
  color: var(--ink-2);
  font-size: var(--text-xs);
  font-weight: 550;
}

.login-input {
  width: 100%;
  height: 92rpx;
  padding: 0 24rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 22rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-base);
  transition: border-color 160ms ease, background-color 160ms ease;
}

.login-input:focus {
  border-color: rgba(11, 99, 240, 0.55);
  background: var(--surface);
}

.login-placeholder {
  color: var(--faint);
}

.field-password {
  position: relative;
}

.login-error {
  position: absolute;
  top: calc(100% + 6rpx);
  right: 0;
  left: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  height: 40rpx;
  padding: 0 16rpx;
  border-radius: 12rpx;
  background: var(--red-soft);
}

.login-error-text {
  width: 100%;
  overflow: hidden;
  color: var(--red);
  font-size: var(--text-xs);
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.login-submit {
  width: 100%;
  height: 92rpx;
  margin-top: 20rpx;
  border: 0;
  border-radius: 999rpx;
  background: var(--primary);
  color: #ffffff;
  font-size: var(--text-base);
  font-weight: 650;
  line-height: 92rpx;
  box-shadow: 0 10rpx 24rpx var(--primary-glow);
}

.login-submit::after {
  border: 0;
}

.login-submit:active {
  background: var(--primary-press);
  transform: scale(0.99);
}

.login-submit.is-idle {
  background: var(--surface-3);
  color: var(--muted);
  box-shadow: none;
}

.login-foot {
  margin-top: auto;
  padding-top: 56rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  text-align: center;
}
</style>
