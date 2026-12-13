import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

// 鸿蒙编译时 uni-app 从 'vue' 导入 isInSSRComponentSetup，官方 vue 运行时并未导出它；
// DCloud 自带的 uni-app-vue 运行时包含该导出，鸿蒙构建时把 vue 指过去。
const harmonyVue = fileURLToPath(
  new URL('./node_modules/@dcloudio/uni-app-vue/dist/vue.runtime.esm.dev.js', import.meta.url),
)

export default defineConfig({
  plugins: [uni()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      ...(process.env.UNI_PLATFORM === 'app-harmony' ? { vue: harmonyVue } : {}),
    },
  },
})
