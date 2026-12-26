import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import {
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  resolveTheme,
  type AppearanceSettings,
  type FontScale,
  type ThemePreference,
} from '@/utils/appearance'

export type { AppearanceSettings, FontScale, ThemePreference }
export { normalizeAppearance, resolveTheme }

const STORAGE_KEY = 'workbench.appearance.v1'
export const APPEARANCE_EVENT = 'workbench:appearance'

// 同一页面上下文内的组件共享这一份状态（Shell 里的「我的」改完，Shell 根节点立即跟着变）。
const appearanceState = ref<AppearanceSettings>({ ...DEFAULT_APPEARANCE })
const systemDarkState = ref(false)

export function loadAppearance(): AppearanceSettings {
  try {
    if (typeof uni === 'undefined') return { ...DEFAULT_APPEARANCE }
    return normalizeAppearance(uni.getStorageSync(STORAGE_KEY))
  } catch {
    return { ...DEFAULT_APPEARANCE }
  }
}

/** H5 的页面底色在 body 上，App 端在 page 上：两边都同步一次，切换主题时不露白边。 */
function applyDocumentTheme(theme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return
  try {
    const background = theme === 'dark' ? '#0b1220' : '#f4f7fc'
    document.documentElement.style.colorScheme = theme
    document.body.style.background = background
    const pageBody = document.querySelector('uni-page-body') as HTMLElement | null
    if (pageBody) pageBody.style.background = background
  } catch {
    // 非 H5 环境没有 document，忽略。
  }
}

function readSystemDark(): boolean {
  try {
    if (typeof uni === 'undefined') return false
    const info = typeof uni.getSystemInfoSync === 'function' ? uni.getSystemInfoSync() : null
    const theme = (info as { theme?: string } | null)?.theme
    if (theme === 'dark') return true
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches
    }
  } catch {
    // 读不到系统主题时按浅色处理。
  }
  return false
}

/** 从本机存储重新读取外观偏好（页面 onShow 时调用）。 */
export function syncAppearanceState(): void {
  appearanceState.value = loadAppearance()
  systemDarkState.value = readSystemDark()
}

export function saveAppearance(next: AppearanceSettings): AppearanceSettings {
  const value = normalizeAppearance(next)
  try {
    if (typeof uni !== 'undefined') uni.setStorageSync(STORAGE_KEY, value)
  } catch {
    // 偏好写失败只影响下次启动，当前页面仍然生效。
  }
  appearanceState.value = value
  systemDarkState.value = readSystemDark()
  applyDocumentTheme(resolveTheme(value.theme, systemDarkState.value))
  if (typeof uni !== 'undefined' && typeof uni.$emit === 'function') {
    uni.$emit(APPEARANCE_EVENT, value)
  }
  return value
}

export function setTheme(theme: ThemePreference): void {
  saveAppearance({ ...appearanceState.value, theme })
}

export function setFontScale(fontScale: FontScale): void {
  saveAppearance({ ...appearanceState.value, fontScale })
}

/** 给设置页这类页面内组件用：只读当前外观 + 修改入口，不注册页面生命周期。 */
export function useAppearanceState() {
  return {
    appearance: computed(() => appearanceState.value),
    resolvedTheme: computed(() => resolveTheme(appearanceState.value.theme, systemDarkState.value)),
    setTheme,
    setFontScale,
  }
}

/**
 * 每个页面（Shell / 会话页 / 登录页）在自己的根节点上挂 themeClass + fontClass。
 * App 端各页面是独立 webview，所以 onShow 时重新读一次本机偏好，保证从「我的」改完
 * 回到会话页也立即生效；Shell 内切换视图则靠模块状态与全局事件即时更新。
 */
export function useAppearance() {
  function refresh(): void {
    syncAppearanceState()
    applyDocumentTheme(resolveTheme(appearanceState.value.theme, systemDarkState.value))
  }

  function onChanged(next: unknown): void {
    appearanceState.value = normalizeAppearance(next)
  }

  function onSystemTheme(result: { theme?: string }): void {
    systemDarkState.value = result.theme === 'dark'
  }

  onMounted(() => {
    refresh()
    if (typeof uni !== 'undefined' && typeof uni.$on === 'function') uni.$on(APPEARANCE_EVENT, onChanged)
    if (typeof uni !== 'undefined' && typeof uni.onThemeChange === 'function') uni.onThemeChange(onSystemTheme)
  })

  onShow(() => {
    refresh()
  })

  onUnmounted(() => {
    if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off(APPEARANCE_EVENT, onChanged)
    if (typeof uni !== 'undefined' && typeof uni.offThemeChange === 'function') uni.offThemeChange(onSystemTheme)
  })

  const resolvedTheme = computed(() => resolveTheme(appearanceState.value.theme, systemDarkState.value))
  const themeClass = computed(() => (resolvedTheme.value === 'dark' ? 'theme-dark' : 'theme-light'))
  const fontClass = computed(() => `font-${appearanceState.value.fontScale}`)

  return { appearance: appearanceState, resolvedTheme, themeClass, fontClass, refresh }
}
