/**
 * 解析 http(s) 地址的协议和主机。
 *
 * 不能用全局 `new URL()`：uni-app App-Plus 的 JS 运行时里没有 URL（H5/浏览器有）。
 * 0.1.19 在地址规范化里用了它，手机上一绑工作台就直接抛错，界面上表现成
 * “这台工作台没有上报网关地址”。这里用正则解析，只取判断主机白名单需要的两部分。
 */
export interface HttpUrlParts {
  protocol: 'http' | 'https'
  hostname: string
}

export function parseHttpUrl(raw: string): HttpUrlParts | null {
  const match = /^(https?):\/\/([^/?#\s]+)/i.exec(raw.trim())
  if (!match) return null
  const authority = match[2] ?? ''
  // 去掉 user:pass@ 前缀；IPv6 字面量（[::1]）保留方括号。
  const hostPart = authority.includes('@') ? authority.slice(authority.lastIndexOf('@') + 1) : authority
  const hostname = (/^\[[^\]]+\]/.exec(hostPart)?.[0] ?? hostPart.replace(/:\d+$/, '')).toLowerCase()
  if (!hostname) return null
  return { protocol: match[1]!.toLowerCase() as 'http' | 'https', hostname }
}