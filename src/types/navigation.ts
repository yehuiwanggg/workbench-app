/** 一级 Tab 的唯一标识，Shell 与各视图共用，避免字符串散落。 */
export type TabKey = 'home' | 'sessions' | 'projects' | 'workbenches' | 'profile'

export const TAB_KEYS: TabKey[] = ['home', 'sessions', 'projects', 'workbenches', 'profile']

export function isTabKey(value: unknown): value is TabKey {
  return typeof value === 'string' && (TAB_KEYS as string[]).includes(value)
}
