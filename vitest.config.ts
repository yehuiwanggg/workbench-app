import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: [
      // 原生 UTS 插件在 Node 单测里不可用：安全存储用空实现（测试可再 vi.mock 覆盖）。
      {
        find: /^@\/uni_modules\/wb-secure-store$/,
        replacement: fileURLToPath(new URL('./src/test-stubs/wb-secure-store.ts', import.meta.url)),
      },
      {
        find: /^@\/uni_modules\/wb-attachments$/,
        replacement: fileURLToPath(new URL('./src/test-stubs/wb-attachments.ts', import.meta.url)),
      },
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
})
