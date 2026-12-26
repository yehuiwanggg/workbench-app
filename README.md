# workbench-app

<p align="center">
  <img src="docs/assets/banner.png" alt="workbench-app" width="100%">
</p>

<p align="center">
  <a href="https://github.com/yehuiwanggg/workbench-app"><img src="https://img.shields.io/badge/GitHub-yehuiwanggg%2Fworkbench--app-181717?logo=github&logoColor=white" alt="GitHub"></a>
  <a href="https://gitee.com/yehuiwang/workbench-app"><img src="https://img.shields.io/badge/Gitee-yehuiwang%2Fworkbench--app-C71D23?logo=gitee&logoColor=white" alt="Gitee"></a>
  <img src="https://img.shields.io/badge/License-MIT-green" alt="License: MIT">
  <img src="https://img.shields.io/badge/uni--app-Vue%203-42B883?logo=vue.js&logoColor=white" alt="uni-app + Vue 3">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
</p>

**workbench-app** 是 Person Workbench 的手机远程客户端，uni-app（Vue 3 + TypeScript + Vite）。已具备账号登录/注册、账号下工作台绑定、常驻 Shell（首页/会话/项目/工作台/我的五个视图，切换不重建页面）、待处理首页、实时流与看门狗、会话页增强（消息操作、图片预览、子智能体续聊/中断、排队区）、输入增强（常用语、粘贴、拍照直发、语音输入）、设备页（运行状态/日志/构建/重启/短时预览/按工作台撤销授权）、离线只读缓存与离线任务队列、定时任务、深色模式与字号/宽屏适配、应用锁与安全存储，以及团队协作（成员、项目与分享、工作项分配/评审/评论）。

三端仓库：[person-workbench（桌面端）](https://github.com/yehuiwanggg/person-workbench) · [workbench-server（手机远程控制面）](https://github.com/yehuiwanggg/workbench-server) · **workbench-app（手机客户端）**（Gitee 镜像：[workbench-app](https://gitee.com/yehuiwang/workbench-app)）

[三端项目发展计划](https://github.com/yehuiwanggg/person-workbench/blob/master/docs/项目发展计划.md) · [当前交接](docs/handoff-current.md) · [体验清单](docs/pending-ux.md) · [会话页审计](docs/session-page-audit-2026-12-21.md)

## 界面

| 会话 | 工作台 |
| --- | --- |
| ![会话](docs/assets/screenshots/sessions.png) | ![工作台](docs/assets/screenshots/workbenches.png) |

## 本地运行

```bash
npm install
npm run dev:h5 -- --host 127.0.0.1 --port 5173
```

控制面地址在打包时从配置文件读取：把 `.env.production.example` 复制为 `.env.production.local`（该文件不入 Git）并填写 `VITE_CONTROL_PLANE_URL`，打包后手机端直接使用该地址，不提供地址设置。仓库的 `.env.production` 不提交任何人的公网地址。本地开发默认回退 `http://127.0.0.1:8799`，也可通过 `VITE_CONTROL_PLANE_URL` 覆盖。

连接本机工作台：登录接口由控制面提供（地址由打包配置决定），控制面不可达时 App 登录会提示无法连接服务器；登录后拉会话/工作台数据还需要桌面端 `Person Workbench` 运行，并在 `设置 → 手机` 登录同一账号、注册这台电脑。无需配对码，App 工作台页会把账号下尚未绑定的电脑列在「账号下的工作台」里，点「连接」即可绑定。手机添加工作台时如果桌面只上报局域网网关，App 会尝试控制面同主机的 8792 公网网关；桌面端未设置公网地址时请确认该端口可达。H5 真机调试时 dev server 要监听局域网：`npm run dev:h5 -- --host 0.0.0.0 --port 5174`。

H5 调试建议使用 Chrome DevTools 的设备模拟（390×844、DPR 2）；直接以桌面窗口打开时 uni-app 的 rpx 会按桌面宽度换算。

## 构建与检查

```bash
npm run type-check
npm run test
npm run build:h5
npm run check        # type-check + test + build:h5
```

Android 打包需在 HBuilderX 中导入本目录，使用自定义基座或云打包；本机未安装 Android SDK，因此当前以 H5 完成联调。`npm run build:app` 只生成 App 资源，不产出 APK。

附件、拍照直发与应用锁/安全存储依赖原生模块：`src/uni_modules/wb-attachments`（含 Android 拍照 `capturePhoto`）、`src/uni_modules/wb-secure-store`（Android Keystore AES-GCM）以及 `manifest.json` 的 `Fingerprint` 模块。**这些改动必须重新云打包 APK 或自定义基座，旧 APK 无法仅靠 WGT 获得插件。** 系统推送需在 HBuilderX 启用 UniPush 2.0，并在控制面配置 `CP_PUSH_ENDPOINT`（未启用时 App 自动跳过，继续使用本地通知）。卓易通安装 APK 使用 Android 实现。原生鸿蒙请运行 `npm run build:harmony`，再用 HBuilderX 导入 `dist/build/app-harmony` 进行原生编译、签名和真机验证。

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
  pages/       shell（五 Tab 常驻壳）、登录、会话详情、团队成员、团队项目、工作项、离线任务队列、定时任务、预览等
  views/       home / sessions / projects / workbenches / profile
  components/  AppIcon、AppStatusBar、AppTabbar、ChatComposer、ChatHeader、ChatDiffViewer、DeviceWorkbenchPanel、AppLockOverlay 等
  api/         控制面请求层与网关 API（http/auth/workbenches/gateway/tasks/team/projects/work-items/queued-tasks）
  stores/      session、attentions、task-feed、task-watcher、update-progress
  services/    安全存储、应用锁、通知、推送、离线缓存、发件箱、更新、语音输入、工作台连接等
  types/       控制面 DTO、导航类型
  utils/       时间格式化、任务流、团队与工作项、日程、更新节流等纯函数
  styles/      app/mobile/chat 三套全局样式与设计令牌
```

设备私钥与登录 token 通过 `services/secure-storage.ts` 存入 `wb-secure-store`（Android Keystore AES-GCM），旧的明文存储会在读取时迁移并清理；H5 调试环境退回本地存储。

## 许可

[MIT License](LICENSE) © 2026 yehuiwang
