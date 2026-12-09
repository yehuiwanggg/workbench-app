<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { ApiError } from '@/api/http'
import { confirmPairing } from '@/api/workbenches'
import { detectDeviceName, loadOrCreateDeviceIdentity, savePairing } from '@/services/device-identity'
import type { PairingResult } from '@/types/control-plane'

const workbenchId = ref('')
const workbenchName = ref('')
const code = ref('')
const deviceName = ref(detectDeviceName())
const busy = ref(false)
const error = ref('')
const result = ref<PairingResult | null>(null)

const canSubmit = computed(() => /^\d{6}$/.test(code.value) && deviceName.value.trim().length > 0)

onLoad((query) => {
  workbenchId.value = decodeURIComponent(query?.workbenchId ?? '')
  workbenchName.value = decodeURIComponent(query?.name ?? '工作台')
  if (!workbenchId.value) error.value = '缺少工作台信息，请返回重新选择'
})

function onCodeInput(event: Event): void {
  const detail = (event as unknown as { detail: { value: string } }).detail
  code.value = detail.value.replace(/\D/g, '').slice(0, 6)
}

async function submit(): Promise<void> {
  if (busy.value || !canSubmit.value || !workbenchId.value) return
  busy.value = true
  error.value = ''
  try {
    const identity = loadOrCreateDeviceIdentity()
    const paired = await confirmPairing({
      workbenchId: workbenchId.value,
      code: code.value,
      deviceName: deviceName.value.trim(),
      devicePublicKey: identity.publicKey,
    })
    savePairing({
      deviceId: paired.device.id,
      deviceName: paired.device.name,
      workbenchId: paired.workbench.id,
      workbenchName: paired.workbench.name,
      pairedAt: new Date().toISOString(),
    })
    result.value = paired
  } catch (value) {
    error.value =
      value instanceof ApiError || value instanceof Error
        ? value.message
        : '配对失败，请稍后再试'
  } finally {
    busy.value = false
  }
}

function goBack(): void {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/workbenches/index' }),
  })
}

function backToWorkbenches(): void {
  uni.reLaunch({ url: '/pages/workbenches/index' })
}
</script>

<template>
  <view class="screen">
    <view class="safe-top page-pad">
      <view class="nav-row">
        <view class="back-btn" @tap="goBack"><text class="back-arrow">‹</text></view>
        <text class="nav-title">配对工作台</text>
        <view class="nav-placeholder" />
      </view>

      <view v-if="result" class="success">
        <view class="success-mark">
          <view class="check-stem" />
          <view class="check-arm" />
        </view>
        <text class="success-title">配对完成</text>
        <text class="success-text">这台手机已连接到「{{ result.workbench.name }}」</text>
        <view class="card device-card">
          <view class="device-row">
            <text class="device-label">设备</text>
            <text class="device-value">{{ result.device.name }}</text>
          </view>
          <view class="device-row">
            <text class="device-label">工作台</text>
            <text class="device-value">{{ result.workbench.name }}</text>
          </view>
        </view>
        <button class="btn btn-primary success-btn" @tap="backToWorkbenches">返回工作台</button>
      </view>

      <view v-else class="content">
        <view class="intro">
          <text class="title-lg">输入配对码</text>
          <text class="intro-text">{{ workbenchName }} · 配对码由电脑端「设置 → 手机」生成，5 分钟内有效。</text>
        </view>

        <view class="card pair-card">
          <view class="field">
            <text class="field-label">6 位配对码</text>
            <input
              class="input code-input"
              type="number"
              :value="code"
              :maxlength="6"
              placeholder="000000"
              placeholder-class="input-placeholder"
              @input="onCodeInput"
            />
          </view>

          <view class="field">
            <text class="field-label">设备名称</text>
            <input
              v-model="deviceName"
              class="input"
              maxlength="32"
              placeholder="给这台手机起个名字"
              placeholder-class="input-placeholder"
            />
          </view>

          <text v-if="error" class="error-text">{{ error }}</text>

          <button
            class="btn btn-primary pair-btn"
            :disabled="busy || !canSubmit"
            :loading="busy"
            @tap="submit"
          >
            {{ busy ? '正在配对…' : '确认配对' }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.nav-title {
  font-size: 30rpx;
  font-weight: 600;
}

.nav-placeholder {
  width: 64rpx;
  height: 64rpx;
}

.back-arrow {
  font-size: 52rpx;
  line-height: 1;
  margin-top: -6rpx;
  color: var(--ink);
}

.chevron-left {
  transform: rotate(-45deg);
  margin-left: 8rpx;
}

.content {
  margin-top: 56rpx;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  margin-bottom: 40rpx;
}

.intro-text {
  font-size: 25rpx;
  color: var(--muted);
  line-height: 1.65;
}

.pair-card {
  padding: 36rpx 32rpx 40rpx;
  display: flex;
  flex-direction: column;
  gap: 30rpx;
}

.code-input {
  height: 112rpx;
  font-family: var(--mono);
  font-size: 52rpx;
  letter-spacing: 20rpx;
  text-align: center;
  font-weight: 600;
}

.pair-btn {
  margin-top: 6rpx;
}

.success {
  margin-top: 100rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.success-mark {
  width: 128rpx;
  height: 128rpx;
  border-radius: 50%;
  background: var(--green-soft);
  position: relative;
  margin-bottom: 32rpx;
}

.check-stem,
.check-arm {
  position: absolute;
  background: var(--green);
  border-radius: 4rpx;
}

.check-stem {
  width: 10rpx;
  height: 44rpx;
  left: 62rpx;
  top: 46rpx;
  transform: rotate(45deg);
}

.check-arm {
  width: 10rpx;
  height: 24rpx;
  left: 43rpx;
  top: 68rpx;
  transform: rotate(-48deg);
}

.success-title {
  font-size: 44rpx;
  font-weight: 700;
  line-height: 1.3;
}

.success-text {
  margin-top: 14rpx;
  font-size: 26rpx;
  color: var(--muted);
}

.device-card {
  width: 100%;
  margin-top: 48rpx;
  padding: 12rpx 30rpx;
}

.device-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 88rpx;
  border-bottom: 1rpx solid var(--line);
}

.device-row:last-child {
  border-bottom: none;
}

.device-label {
  font-size: 25rpx;
  color: var(--muted);
}

.device-value {
  font-size: 27rpx;
  font-weight: 500;
}

.success-btn {
  width: 100%;
  margin-top: 48rpx;
}
</style>
