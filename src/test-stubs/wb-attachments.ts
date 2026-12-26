/** Node 单测里的原生附件插件空实现；具体用例会用 vi.mock 替换。 */
export function pickFiles(_images: boolean, _limit: number, done: (value: string, error: string) => void): void {
  done('', '原生附件插件在单测中不可用')
}

export function readPart(_path: string, _offset: number, _length: number, done: (value: string, error: string) => void): void {
  done('', '原生附件插件在单测中不可用')
}

export function removeFile(_path: string): void {
  // 空实现
}

export function capturePhoto(done: (value: string, error: string) => void): void {
  done('', '原生附件插件在单测中不可用')
}
