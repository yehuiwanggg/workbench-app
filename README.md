# workbench-app

Workbench 手机远程客户端，uni-app（Vue 3 + TypeScript + Vite）。M1 账号登录/注册、工作台列表、设备身份、配对码确认已完成；主页面（会话/项目/我的/会话详情/运行设置/回答问题）已按 `person-workbench/design/mobile-app-prototype` 实现，并通过本机网关读取真实会话、发送消息、停止当前轮和回答提问。

## 本地运行

```bash
npm install
npm run dev:h5 -- --host 127.0.0.1 --port 5173
```

默认控制面地址为 `http://127.0.0.1:8790`，可在登录页「服务器 → 修改」中调整，或构建时设置 `VITE_CONTROL_PLANE_URL`。

连接本机工作台：桌面端 `设置 → 手机远程 → 局域网访问` 打开并复制地址、访问令牌，App「我的 → 网关地址/网关令牌」填入。H5 真机调试时 dev server 要监听局域网：`npm run dev:h5 -- --host 0.0.0.0 --port 5174`。

H5 调试建议使用 Chrome DevTools 的设备模拟（390×844、DPR 2）；直接以桌面窗口打开时 uni-app 的 rpx 会按桌面宽度换算。

## 构建与检查

```bash
npm run type-check
npm run test
npm run build:h5
npm run check        # type-check + test + build:h5
```

Android 打包需在 HBuilderX 中导入本目录，使用自定义基座或云打包；本机未安装 Android SDK，因此当前以 H5 完成联调。`npm run build:app` 只生成 App 资源，不产出 APK。

### 真机调试（HBuilder 标准基座，秒级热更新）

改动只涉及 `src/` 里的页面和组件时，不必重新打包 APK：把 `npm run build:app` 的产物直接推给已安装的 HBuilder 基座即可，约十秒看到效果。

```bash
npm run build:app
adb push dist/build/app/. /sdcard/Android/data/io.dcloud.HBuilder/apps/HBuilder/www
adb shell am force-stop io.dcloud.HBuilder
sleep 2
adb shell am start -n io.dcloud.HBuilder/io.dcloud.PandoraEntry \
  --es appid __UNI__99DA4AF --ez externalStorage true --ez needUpdateApp false --ez reload true
```

`am force-stop` 后要等进程真正退出再 `am start`；两个命令连着执行时，启动意图可能被尚未退干净的旧进程接住，页面还是上一版资源，看起来像「改了没生效」。

appid 取自 `src/manifest.json`。新增原生插件或改 `manifest.json` 的原生配置时，这条路径不适用，仍需自定义基座或云打包。

## 目录

```text
src/
  pages/       登录、会话、项目、工作台、配对、会话详情、运行设置、回答问题、我的
  components/  AppIcon、AppStatusBar、AppTabbar、ChatHeader、ChatComposer
  api/         控制面请求层（http/auth/workbenches）
  stores/      session 会话状态
  services/    token-store、device-identity（P-256 密钥对）、workbench-alias（本机备注）
  types/       控制面 DTO
  utils/       时间格式化等纯函数
  styles/      app/mobile/chat 三套全局样式与设计令牌
```

设备私钥与登录 token 目前存在 `uni.setStorageSync`，M2 接入 UTS/Android Keystore 插件后迁移，M1 仅用于联调。
