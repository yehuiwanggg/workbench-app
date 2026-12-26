/** Node 单测里的原生安全存储空实现：所有写入都退回普通存储。 */
export function secureSet(_key: string, _value: string): boolean {
  return false
}

export function secureGet(_key: string): string | null {
  return null
}

export function secureRemove(_key: string): void {
  // 空实现
}
