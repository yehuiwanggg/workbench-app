/**
 * 图标数据与生成器。
 *
 * 背景：uni-app 的 App 端页面里，模板中的内联 <svg> 不会被 WebView 渲染（H5 正常，App 端直接不显示），
 * 之前图标全部走内联 SVG，导致真机上发送按钮、列表图标等全是空白圆圈。
 * 这里改成「把 SVG 编码成 data URI 当背景图」，WebView 的 CSS background-image 支持 SVG data URI，
 * H5 与 App 端表现一致，也不需要额外字体文件。
 *
 * 代价是 background-image 无法继承 currentColor，所以按语义提供有限的 tone；
 * 需要新颜色时在这里补一个 tone，不要在页面里写死色值。
 */

export type IconTone = 'ink' | 'ink2' | 'muted' | 'faint' | 'white' | 'primary' | 'success' | 'green' | 'red' | 'orange'

/** 与 styles/app.scss 中的视觉令牌保持一致；green 保留为历史别名，统一指向品牌蓝。 */
const TONES: Record<IconTone, string> = {
  ink: '#0f172a',
  ink2: '#334155',
  muted: '#64748b',
  faint: '#94a3b8',
  white: '#ffffff',
  primary: '#0b63f0',
  success: '#12b76a',
  green: '#0b63f0',
  red: '#dc2626',
  orange: '#b45309',
}

/**
 * 24 网格、描边风格（stroke-width 由调用方给，默认 1.8）。
 * `{c}` 会被替换成当前 tone 的颜色，用于必须实心的少量图形（如 more 的三个点）。
 */
const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4.5 4.5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.35-5.66"/><path d="M20 4.5V9h-4.5"/>',
  monitor:
    '<rect x="2.5" y="4" width="19" height="12.5" rx="2.2"/><path d="M8 20h8M12 16.5V20"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1.8"/><path d="M2 19h20"/>',
  smartphone:
    '<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M11 18.5h2"/>',
  server:
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-up': '<path d="m6 15 6-6 6 6"/>',
  'chevron-left': '<path d="m15 6-6 6 6 6"/>',
  'chevron-right': '<path d="m9 6 6 6-6 6"/>',
  'arrow-left': '<path d="M19 12H5m6 6-6-6 6-6"/>',
  'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  'arrow-up': '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  'arrow-down': '<path d="M12 5v14m6-6-6 6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  checklist: '<path d="M4 6.4 5.2 7.6 7.6 5.3"/><path d="M4 12.4 5.2 13.6 7.6 11.3"/><path d="M4 18.4 5.2 19.6 7.6 17.3"/><path d="M10.5 7h9M10.5 13h9M10.5 19h9"/>',
  more:
    '<circle cx="5" cy="12" r="1.35" fill="{c}" stroke="none"/><circle cx="12" cy="12" r="1.35" fill="{c}" stroke="none"/><circle cx="19" cy="12" r="1.35" fill="{c}" stroke="none"/>',
  folder:
    '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  file: '<path d="M6 3.5h7.5L18 8v12.5H6z"/><path d="M13.5 3.5V8H18"/>',
  image:
    '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.4"/><path d="m4.8 17.2 4.5-4.5 3.9 3.9 2.2-2.2 4 4"/>',
  camera:
    '<path d="M4 8.5h3l1.4-2h7.2L17 8.5h3v10H4z"/><circle cx="12" cy="13.5" r="3.2"/>',
  microphone:
    '<rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"/>',
  user:
    '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.5 3.1-5.6 7-5.6s7 2.1 7 5.6"/>',
  team:
    '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.5-4.8 5.5-4.8s5.5 1.8 5.5 4.8"/><path d="M16 5.6a3 3 0 0 1 0 5.8M17.6 14.6c1.7.5 2.9 2 2.9 4.4"/>',
  message:
    '<path d="M20.5 11.6a8.3 8.3 0 0 1-8.3 8.3H5.6l-2 2v-9.4A8.3 8.3 0 0 1 11.9 4.2h.3a8.3 8.3 0 0 1 8.3 7.4z"/>',
  grid:
    '<rect x="4" y="4" width="6.6" height="6.6" rx="1.6"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.6"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.6"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.6"/>',
  home: '<path d="m4 10.5 8-6.5 8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M9.5 20.5v-6h5v6"/>',
  sliders:
    '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  palette:
    '<path d="M12 3a9 9 0 1 0 0 18h1.5a1.5 1.5 0 0 0 0-3H13a2 2 0 0 1 0-4h3a5 5 0 0 0 5-5c0-3.3-4-6-9-6z"/><circle cx="7.6" cy="10" r=".95" fill="{c}" stroke="none"/><circle cx="10" cy="6.6" r=".95" fill="{c}" stroke="none"/><circle cx="14.4" cy="6.6" r=".95" fill="{c}" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.2M12 7.6v.6"/>',
  alert: '<path d="M12 4 3.2 20h17.6z"/><path d="M12 9.4v4.8M12 17.2v.6"/>',
  logout:
    '<path d="M14.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3.5"/><path d="m10 16-4-4 4-4M6 12h9"/>',
  terminal:
    '<rect x="3" y="4" width="18" height="16" rx="2.2"/><path d="m7 9.5 2.8 2.5L7 14.5M12.5 15h4.5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.4"/>',
  play: '<path d="M8 5.6v12.8L18.5 12z"/>',
  git:
    '<circle cx="6.6" cy="6" r="2"/><circle cx="17.4" cy="6" r="2"/><circle cx="6.6" cy="18" r="2"/><path d="M6.6 8v8M8.6 6h5.8a3 3 0 0 1 3 3v3"/>',
  code: '<path d="m9 7.5-5 4.5 5 4.5M15 7.5l5 4.5-5 4.5"/>',
  wifi:
    '<path d="M4 9.6a12 12 0 0 1 16 0M7.6 13a7 7 0 0 1 8.8 0M10.9 16.3a2.2 2.2 0 0 1 2.2 0"/>',
  signal: '<path d="M4 19v-3M9 19v-6M14 19v-9M19 19V5"/>',
  battery:
    '<rect x="3" y="7" width="15" height="10" rx="2.6"/><path d="M20 10.5v3"/><rect x="5" y="9" width="9" height="6" rx="1.2" fill="{c}" stroke="none"/>',
  key: '<circle cx="8.6" cy="15.4" r="3.6"/><path d="m11.2 12.8 8-8M16.4 5l2.8 2.8M14.4 7l2.8 2.8"/>',
  lock: '<rect x="4.6" y="10" width="14.8" height="10" rx="2.6"/><path d="M8 10V7.6a4 4 0 0 1 8 0V10"/>',
  shield: '<path d="M12 3.4 19 6v6c0 4-3 6.6-7 8.6-4-2-7-4.6-7-8.6V6z"/><path d="m9 12 2.1 2.1L15.2 10"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.1 2"/>',
  calendar:
    '<rect x="3.5" y="5.5" width="17" height="15" rx="2.6"/><path d="M8 3.5v4M16 3.5v4M3.5 10.5h17"/>',
  cloud: '<path d="M7.2 18a4.2 4.2 0 0 1 .6-8.36A5.6 5.6 0 0 1 18 10.7a3.65 3.65 0 0 1-.7 7.3z"/>',
  download: '<path d="M12 4v10m3.6-3.4L12 14.2l-3.6-3.6"/><path d="M5 18.5h14"/>',
  upload: '<path d="M12 14.2V4.2M8.4 7.8 12 4.2l3.6 3.6"/><path d="M5 18.5h14"/>',
  link: '<path d="M10.6 13.4a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7L11.2 7.1"/><path d="M13.4 10.6a4 4 0 0 0-5.7 0l-2.3 2.3a4 4 0 0 0 5.7 5.7l1.7-1.7"/>',
  copy: '<rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.6"/><path d="M15.6 8.4V7a2.6 2.6 0 0 0-2.6-2.6H7A2.6 2.6 0 0 0 4.4 7v6a2.6 2.6 0 0 0 2.6 2.6h1.4"/>',
  trash:
    '<path d="M4.5 7h15M9.6 7V5.6h4.8V7M6.6 7l.8 12.4h9.2L17.4 7"/><path d="M10.4 11v5M13.6 11v5"/>',
  edit: '<path d="M4.6 19.4h3.9L19.6 8.3l-3.9-3.9L4.6 15.5z"/><path d="m14 6.2 3.9 3.9"/>',
  eye: '<path d="M2.6 12S6.1 6.6 12 6.6 21.4 12 21.4 12 17.9 17.4 12 17.4 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="2.7"/>',
  bell: '<path d="M18 15.4V11a6 6 0 1 0-12 0v4.4L4.6 18h14.8z"/><path d="M10 18a2 2 0 0 0 4 0"/>',
  star: '<path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8z"/>',
  pin: '<path d="M9 3.5h6l-.8 5.6 3.3 3.1v1.8h-5V21h-1v-7H6.5v-1.8l3.3-3.1z"/>',
  paperclip:
    '<path d="M19.6 11.6 12.3 18.9a4.5 4.5 0 0 1-6.4-6.4l7.5-7.5a3 3 0 0 1 4.3 4.3l-7.4 7.4a1.55 1.55 0 0 1-2.2-2.2l6.9-6.9"/>',
  send: '<path d="M20.6 3.4 3.4 10.1l6.5 2.6 2.6 6.5z"/><path d="m9.9 12.7 4.6-4.6"/>',
  qr:
    '<rect x="4" y="4" width="6.2" height="6.2" rx="1.2"/><rect x="13.8" y="4" width="6.2" height="6.2" rx="1.2"/><rect x="4" y="13.8" width="6.2" height="6.2" rx="1.2"/><path d="M14 14h2.4v2.4H14zM18.4 14v2.4M14 18.6v1.4h6.2"/>',
  sparkle:
    '<path d="m12 3.8 1.7 4.4 4.4 1.8-4.4 1.8L12 16.2l-1.7-4.4L5.9 10l4.4-1.8z"/><path d="m18.2 15.6.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
}

/** 兜底图标：图标名打错时不要留空白，画一个问号圆。 */
ICONS.help = '<circle cx="12" cy="12" r="8.8"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9M12 17v.5"/>'

export function iconUri(name: string, tone: IconTone = 'ink', strokeWidth = 1.8): string {
  const shapes = ICONS[name] ?? ICONS.help
  const color = TONES[tone] ?? TONES.ink
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}"` +
    ` stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">` +
    `${shapes.replace(/\{c\}/g, color)}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
