type Complete = (value: string, error: string) => void
export function pickFiles(images: boolean, limit: number, done: Complete): void
export function readPart(path: string, offset: number, length: number, done: Complete): void
export function removeFile(path: string): void
export function capturePhoto(done: Complete): void
