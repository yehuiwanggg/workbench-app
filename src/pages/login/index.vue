<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppStatusBar from '@/components/AppStatusBar.vue'
import { ApiError } from '@/api/http'
import { detectDeviceName } from '@/services/device-identity'
import { setServerUrl, signIn, signUp, useSession } from '@/stores/session'

const session = useSession()
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const displayName = ref('')
const serverUrl = ref(session.serverUrl)
const editingServer = ref(false)
const busy = ref(false)
const error = ref('')

const isRegister = computed(() => mode.value === 'register')
const canSubmit = computed(() => {
  if (!username.value.trim() || !password.value) return false
  if (isRegister.value && !displayName.value.trim()) return false
  return true
})

onShow(() => {
  serverUrl.value = session.serverUrl
  if (session.signedIn) uni.reLaunch({ url: '/pages/sessions/index' })
})

function toggleMode(next: 'login' | 'register'): void {
  mode.value = next
  error.value = ''
}

function showError(value: unknown): void {
  error.value =
    value instanceof ApiError || value instanceof Error ? value.message : '操作失败，请稍后再试'
}

async function submit(): Promise<void> {
  if (busy.value || !canSubmit.value) return
  busy.value = true
  error.value = ''
  try {
    setServerUrl(serverUrl.value)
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
    uni.reLaunch({ url: '/pages/sessions/index' })
  } catch (value) {
    showError(value)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <view class="screen">
    <AppStatusBar />
    <view class="safe-top page-pad">
      <view class="brand-row">
        <view class="brand-mark"><text class="brand-letter">W</text></view>
        <text class="brand-name">Workbench</text>
      </view>

      <view class="hero">
        <text class="title-xl">{{ isRegister ? '创建账号' : '连接工作台' }}</text>
      </view>

      <view class="card auth-card">
        <view class="seg">
          <view
            class="seg-item"
            :class="{ 'seg-item-active': mode === 'login' }"
            @tap="toggleMode('login')"
          >
            登录
          </view>
          <view
            class="seg-item"
            :class="{ 'seg-item-active': mode === 'register' }"
            @tap="toggleMode('register')"
          >
            注册
          </view>
        </view>

        <view v-if="isRegister" class="field">
          <text class="field-label">显示名称</text>
          <input
            v-model="displayName"
            class="input"
            placeholder="例如：老王的手机"
            placeholder-class="input-placeholder"
            maxlength="32"
          />
        </view>

        <view class="field">
          <text class="field-label">用户名</text>
          <input
            v-model="username"
            class="input"
            placeholder="字母、数字、点或下划线"
            placeholder-class="input-placeholder"
            maxlength="32"
            :adjust-position="true"
          />
        </view>

        <view class="field">
          <text class="field-label">密码</text>
          <input
            v-model="password"
            class="input"
            password
            placeholder="至少 8 位"
            placeholder-class="input-placeholder"
            maxlength="128"
            @confirm="submit"
          />
        </view>

        <text v-if="error" class="error-text">{{ error }}</text>

        <button
          class="btn btn-primary submit-btn"
          :disabled="busy || !canSubmit"
          :loading="busy"
          @tap="submit"
        >
          {{ busy ? '请稍候…' : isRegister ? '注册并登录' : '登录' }}
        </button>
      </view>

      <view class="server">
        <view class="server-row" @tap="editingServer = !editingServer">
          <text class="server-label">服务器</text>
          <text class="server-value">{{ serverUrl || '未设置' }}</text>
          <text class="server-action">{{ editingServer ? '收起' : '修改' }}</text>
        </view>
        <view v-if="editingServer" class="server-edit">
          <input
            v-model="serverUrl"
            class="input server-input"
            placeholder="http://192.168.1.10:8790"
            placeholder-class="input-placeholder"
            @blur="setServerUrl(serverUrl)"
          />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.brand-row {
  display: flex;
  align-items: center;
  gap: 20rpx;
  margin-top: 28rpx;
}

.brand-mark {
  width: 64rpx;
  height: 64rpx;
  border-radius: 18rpx;
  background: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-letter {
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 700;
  line-height: 1;
}

.brand-name {
  font-size: 28rpx;
  font-weight: 600;
  letter-spacing: 1rpx;
}

.hero {
  margin-top: 96rpx;
  margin-bottom: 56rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.auth-card {
  padding: 36rpx 32rpx 40rpx;
  display: flex;
  flex-direction: column;
  gap: 30rpx;
}

.seg {
  display: flex;
  padding: 6rpx;
  border-radius: 999rpx;
  background: var(--surface-3);
}

.seg-item {
  flex: 1;
  height: 64rpx;
  line-height: 64rpx;
  text-align: center;
  font-size: 28rpx;
  color: var(--muted);
  border-radius: 999rpx;
  transition: background-color 180ms, color 180ms;
}

.seg-item-active {
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-1);
}

.submit-btn {
  margin-top: 6rpx;
}

.server {
  margin-top: 48rpx;
}

.server-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-height: 72rpx;
}

.server-label {
  font-size: 24rpx;
  color: var(--muted);
}

.server-value {
  flex: 1;
  font-family: var(--mono);
  font-size: 24rpx;
  color: var(--ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.server-action {
  font-size: 24rpx;
  color: var(--ink-2);
  text-decoration: underline;
  text-underline-offset: 6rpx;
}

.server-edit {
  margin-top: 12rpx;
}

.server-input {
  font-family: var(--mono);
  font-size: 24rpx;
}
</style>
