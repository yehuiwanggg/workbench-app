<script setup lang="ts">
import { ref } from 'vue'
import { loadNotifySettings, saveNotifySettings, type NotifySettings } from '@/services/local-notify'

/** 「我的」里的本地通知设置：总开关、待处理提醒、完成提醒、隐藏通知内容。 */
const settings = ref<NotifySettings>(loadNotifySettings())

const rows: Array<{ key: keyof NotifySettings; title: string; sub: string }> = [
  { key: 'enabled', title: '通知总开关', sub: '关闭后不再弹本地通知' },
  { key: 'pending', title: '待处理提醒', sub: '新的提问或授权到达时提醒' },
  { key: 'completed', title: '完成提醒', sub: '会话从运行中变为完成时提醒' },
  { key: 'hideContent', title: '隐藏通知内容', sub: '通知栏只显示「有新事项需要处理」' },
]

function toggle(key: keyof NotifySettings, event: Event): void {
  const detail = (event as unknown as { detail?: { value?: boolean } }).detail
  const value = detail?.value === true
  settings.value = saveNotifySettings({ ...settings.value, [key]: value })
}
</script>

<template>
  <view class="notify-settings">
    <view v-for="row in rows" :key="row.key" class="notify-row">
      <view class="pw-row-main">
        <text class="pw-row-title">{{ row.title }}</text>
        <text class="notify-sub">{{ row.sub }}</text>
      </view>
      <switch
        class="notify-switch"
        :checked="settings[row.key]"
        :disabled="row.key !== 'enabled' && !settings.enabled"
        color="#0b63f0"
        @change="toggle(row.key, $event)"
      />
    </view>
    <text class="notify-note">
      应用被系统清理后无法自行提醒；锁屏推送需在打包时启用 UniPush，并在控制面配置 CP_PUSH_ENDPOINT。
    </text>
  </view>
</template>

<style scoped lang="scss">
.notify-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx 24rpx;
  border-bottom: 1rpx solid var(--line);
}

.notify-sub {
  display: block;
  margin-top: 2rpx;
  color: var(--muted);
  font-size: var(--text-xs);
}

.notify-switch {
  flex: none;
  transform: scale(0.8);
  transform-origin: right center;
}

.notify-note {
  display: block;
  padding: 16rpx 24rpx 20rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.6;
}
</style>
