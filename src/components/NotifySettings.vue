<script setup lang="ts">
import { computed, ref } from 'vue'
import { loadNotifySettings, saveNotifySettings, type NotifySettings } from '@/services/local-notify'
import { listBindings } from '@/services/bindings'
import { workbenchLabel } from '@/services/workbench-alias'

/** 「我的」里的本地通知设置：总开关、待处理提醒、完成提醒、隐藏通知内容、免打扰时段。 */
const settings = ref<NotifySettings>(loadNotifySettings())
const bindings = computed(() => listBindings())

type SwitchKey = 'enabled' | 'pending' | 'completed' | 'hideContent' | 'quietEnabled'
const rows: Array<{ key: SwitchKey; title: string; sub: string }> = [
  { key: 'enabled', title: '通知总开关', sub: '关闭后不再弹本地通知' },
  { key: 'pending', title: '待处理提醒', sub: '新的提问或授权到达时提醒' },
  { key: 'completed', title: '完成提醒', sub: '会话从运行中变为完成时提醒' },
  { key: 'hideContent', title: '隐藏通知内容', sub: '通知栏只显示「有新事项需要处理」' },
  { key: 'quietEnabled', title: '免打扰时段', sub: '时段内不弹本地通知，可跨零点' },
]

function toggle(key: SwitchKey, event: Event): void {
  const detail = (event as unknown as { detail?: { value?: boolean } }).detail
  const value = detail?.value === true
  settings.value = saveNotifySettings({ ...settings.value, [key]: value })
}

function setQuietTime(field: 'quietStart' | 'quietEnd', event: Event): void {
  const value = (event as unknown as { detail?: { value?: string } }).detail?.value
  if (typeof value !== 'string') return
  settings.value = saveNotifySettings({ ...settings.value, [field]: value })
}

function isWorkbenchMuted(id: string): boolean {
  return settings.value.mutedWorkbenchIds.includes(id)
}

function toggleWorkbench(id: string, event: Event): void {
  const detail = (event as unknown as { detail?: { value?: boolean } }).detail
  const notify = detail?.value === true
  const muted = settings.value.mutedWorkbenchIds.filter((item) => item !== id)
  if (!notify) muted.push(id)
  settings.value = saveNotifySettings({ ...settings.value, mutedWorkbenchIds: muted })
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
    <view v-if="settings.quietEnabled" class="notify-quiet">
      <view class="notify-quiet-row">
        <text class="notify-quiet-label">开始时间</text>
        <picker mode="time" :value="settings.quietStart" @change="setQuietTime('quietStart', $event)">
          <view class="notify-time">{{ settings.quietStart }}</view>
        </picker>
      </view>
      <view class="notify-quiet-row">
        <text class="notify-quiet-label">结束时间</text>
        <picker mode="time" :value="settings.quietEnd" @change="setQuietTime('quietEnd', $event)">
          <view class="notify-time">{{ settings.quietEnd }}</view>
        </picker>
      </view>
    </view>
    <view v-if="bindings.length > 0" class="notify-workbenches">
      <text class="notify-sub notify-workbenches-title">按工作台提醒</text>
      <view v-for="binding in bindings" :key="binding.id" class="notify-row">
        <view class="pw-row-main">
          <text class="pw-row-title">{{ workbenchLabel(binding.id, binding.name) }}</text>
          <text class="notify-sub">关闭后这台电脑的任务不再提醒</text>
        </view>
        <switch
          class="notify-switch"
          :checked="!isWorkbenchMuted(binding.id)"
          :disabled="!settings.enabled"
          color="#0b63f0"
          @change="toggleWorkbench(binding.id, $event)"
        />
      </view>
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

.notify-quiet {
  padding: 10rpx 24rpx 14rpx;
  border-bottom: 1rpx solid var(--line);
}

.notify-workbenches-title {
  padding: 14rpx 24rpx 6rpx;
  margin: 0;
}

.notify-quiet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 10rpx 0;
}

.notify-quiet-label {
  color: var(--ink-2);
  font-size: var(--text-sm);
}

.notify-time {
  min-height: 60rpx;
  display: flex;
  align-items: center;
  padding: 0 22rpx;
  border: 1rpx solid var(--line-strong);
  border-radius: 16rpx;
  background: var(--surface-2);
  color: var(--ink);
  font-size: var(--text-sm);
  font-weight: 600;
}

.notify-note {
  display: block;
  padding: 16rpx 24rpx 20rpx;
  color: var(--faint);
  font-size: var(--text-xs);
  line-height: 1.6;
}
</style>
