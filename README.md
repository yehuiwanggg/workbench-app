# workbench-app

Workbench 手机远程客户端，uni-app（Vue 3 + TypeScript + Vite）。当前完成 M1：账号登录/注册、工作台列表、设备身份、配对码确认。

## 本地运行

```bash
npm install
npm run dev:h5 -- --host 127.0.0.1 --port 5173
```

默认控制面地址为 `http://127.0.0.1:8790`，可在登录页「服务器 → 修改」中调整，或构建时设置 `VITE_CONTROL_PLANE_URL`。

H5 调试建议使用 Chrome DevTools 的设备模拟（390×844、DPR 2）；直接以桌面窗口打开时 uni-app 的 rpx 会按桌面宽度换算。

## 构建与检查

```bash
npm run type-check
npm run test
npm run build:h5
npm run check        # type-check + test + build:h5
```

Android 打包需在 HBuilderX 中导入本目录，使用自定义基座或云打包；本机未安装 Android SDK，因此当前以 H5 完成联调。`npm run build:app` 只生成 App 资源，不产出 APK。

## 目录

```text
src/
  pages/       登录、工作台、配对、我的
  components/  BottomTabs 等基础组件
  api/         控制面请求层（http/auth/workbenches）
  stores/      session 会话状态
  services/    token-store、device-identity（P-256 密钥对）
  types/       控制面 DTO
  utils/       时间格式化等纯函数
  styles/      全局设计令牌
```

设备私钥与登录 token 目前存在 `uni.setStorageSync`，M2 接入 UTS/Android Keystore 插件后迁移，M1 仅用于联调。
