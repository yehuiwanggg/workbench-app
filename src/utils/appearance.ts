export type ThemePreference = 'system' | 'light' | 'dark'
export type FontScale = 'small' | 'normal' | 'large'

export interface AppearanceSettings {
  theme: ThemePreference
  fontScale: FontScale
}

export const DEFAULT_APPEARANCE: AppearanceSettings = { theme: 'system', fontScale: 'normal' }

const THEMES: ThemePreference[] = ['system', 'light', 'dark']
const FONT_SCALES: FontScale[] = ['small', 'normal', 'large']

export function normalizeAppearance(raw: unknown): AppearanceSettings {
  if (raw === null || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE }
  const value = raw as Partial<AppearanceSettings>
  return {
    theme: THEMES.includes(value.theme as ThemePreference) ? value.theme as ThemePreference : DEFAULT_APPEARANCE.theme,
    fontScale: FONT_SCALES.includes(value.fontScale as FontScale)
      ? value.fontScale as FontScale
      : DEFAULT_APPEARANCE.fontScale,
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): 'light' | 'dark' {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}
