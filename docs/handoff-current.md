# Workbench App 当前交接

[三端项目发展计划](https://github.com/yehuiwanggg/person-workbench/blob/master/docs/项目发展计划.md) · [运行与打包](../README.md) · [体验清单](pending-ux.md)

会话页功能与代码审计结论见[会话页审计](session-page-audit-2026-12-21.md)，其中待修问题按 H / M / S / L 编号跟踪。

## 2026-12-26 1.0.9 WGT 已发布（工作台项目移到项目页）

- 工作台页移除项目列表，只保留「我的工作台」与「账号下的工作台」。
- 项目页整合两类项目：上方为工作台项目（`DeviceWorkbenchPanel`，支持启动/停止/构建/日志/手机预览），下方为会话项目列表；切换工作台时按 `currentId` 重新挂载工作台项目面板。
- 会话项目卡片改为紧凑单行：图标、名称、路径、会话数、箭头；页面顶部不再显示误导性的“共 N 个项目”（工作台项目数在面板内显示）。
- 已制作并发布 `__UNI__99DA4AF__20261226__v149.wgt`（1.0.9 / versionCode 149，大小 1,200,566 字节，sha256 `e9ea0d602f93254db69d952ad7f8b26c4e058bedb0893b2db67b21fe8acf906a`），`latest.json` 的 `wgt` 更新为 1.0.9 / 149，旧清单备份为 `latest-1.0.8-<时间>.json`。
- 控制面接口返回 `wgt=1.0.9/149`，下载地址 HEAD 200、长度一致。
- **验证**：App `npm run check` 通过（57 个测试文件 273 项 + H5 构建）。

## 2026-12-26 1.0.8 WGT 已发布（未读蓝点与首页任务标题）

- 未读蓝点残留原因：会话页只在点击列表项时写入已读时间，停留期间产生的新回复没有更新已读基线；新增 `markSessionSeen`，在会话页 `onHide` / `onUnload` 时把已读时间推进到当前时刻。
- 首页任务标题使用全局 `.pw-row-title`（18px），此前只改了页面标题「首页」；现在 `.home-task-row .pw-row-title` 改为 `--text-base`（默认 14px / 大字号 16px）。
- 已制作并发布 `__UNI__99DA4AF__20261226__v148.wgt`（1.0.8 / versionCode 148，大小 1,200,378 字节，sha256 `e7fc92d09af23821af78c8cce81fafea33ef4c50f1d3dc2a568d056ad331bb5f`），`latest.json` 的 `wgt` 更新为 1.0.8 / 148，旧清单备份为 `latest-1.0.7-<时间>.json`。
- 控制面接口返回 `wgt=1.0.8/148`，下载地址 HEAD 200、长度一致。
- **验证**：App `npm run check` 通过（57 个测试文件 273 项 + H5 构建）。

## 2026-12-26 1.0.7 WGT 已发布（会话未读蓝点位置修正）

- 会话列表未读蓝点从标题右侧移到标题左侧（置顶图标之后、标题之前），不再被 `flex: 1` 的标题推到右侧与「运行中」并排。
- 已制作并发布 `__UNI__99DA4AF__20261226__v147.wgt`（1.0.7 / versionCode 147，大小 1,200,283 字节，sha256 `2c32f1d50913e44f650af98e619fe96dbf2b93a8665c8e4ed69d9211552fdb15`），`latest.json` 的 `wgt` 更新为 1.0.7 / 147，旧清单备份为 `latest-1.0.6-<时间>.json`。
- 控制面接口返回 `wgt=1.0.7/147`，下载地址 HEAD 200、长度一致。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。

## 2026-12-26 1.0.6 WGT 已发布（移除系统默认操作菜单）

- 新增自绘 `AppActionSheet.vue` 与 `AppConfirmDialog.vue`；全项目 `uni.showActionSheet` 清零（工作台卡片管理、手机预览选择、会话列表操作、会话发件箱）。
- 工作台页删除/断开确认、项目启动/停止/构建/重启确认、发件箱清空确认改用自绘确认框。
- 已制作并发布 `__UNI__99DA4AF__20261226__v146.wgt`（1.0.6 / versionCode 146，大小 1,200,277 字节，sha256 `f449b3dc83ec53a55c93eba88e8c976b1c43b33381b26f3984cf685b74fc7ae2`），`latest.json` 的 `wgt` 更新为 1.0.6 / 146，旧清单备份为 `latest-1.0.5-<时间>.json`。
- 控制面接口返回 `wgt=1.0.6/146`，下载地址 HEAD 200、长度一致。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。剩余旧页面（团队、工作项、Profile、更新提示等）仍使用系统 `uni.showModal`，后续继续替换为自绘确认/输入组件。

## 2026-12-26 1.0.5 WGT 已发布（首页标题缩小）

- 首页标题不再使用 `--text-lg`（大字号模式下为 20px），改为正文令牌 `--text-base`（默认 14px / 小字号 13px / 大字号 16px），并补齐 `theme.scss` 中 `--text-2xs`、`--text-md` 在小/大字号下的覆盖。
- 已制作并发布 `__UNI__99DA4AF__20261226__v145.wgt`（1.0.5 / versionCode 145，大小 1,198,475 字节，sha256 `ae6100b4ec8c44143ccb06be1f578c232c2ecaa7719f5e5b1e23f8b39e78a715`），`latest.json` 的 `wgt` 已更新，旧清单备份为 `latest-1.0.4-<时间>.json`。
- 已校验 WGT 包内 `pages/shell/index.css` 包含 `.pw-page-title.home-title{font-size:var(--text-base)}`，控制面接口返回 `wgt=1.0.5/145`，下载地址 HEAD 200。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。

## 2026-12-26 1.0.4 WGT 已发布

- 通过 HBuilderX CLI 制作 `__UNI__99DA4AF__20261226__v144.wgt`（versionCode 144 / versionName 1.0.4，大小 1,198,451 字节，sha256 `079f16b0852f5beff3e6561a0d4cb93d8d06a8f5b5a131d727bcca8d3d1e56fb`）。
- 已上传到 ECS `/www/workbench/releases/__UNI__99DA4AF/android/`，`latest.json` 的 `wgt` 更新为 1.0.4 / 144（APK 主版本保持 1.0.2 / 142），旧清单备份为 `latest-1.0.3-<时间>.json`。
- 已验证：`GET /cp/v1/apps/__UNI__99DA4AF/releases/latest?platform=android` 返回 `wgt=1.0.4/144`，WGT 下载地址 HEAD 200、长度一致。
- 本次包含字体大小统一、工作台页布局优化，以及 1.0.3 的通知设置二级页、语音停止修复、移除消息长按菜单、应用锁覆盖等改动。

## 2026-12-26 工作台页布局优化（1.0.4 / 144，未发布）

- 工作台页顺序改为：我的工作台 → 账号下的工作台（如有）→ 当前工作台项目；不再让项目列表挡在工作台列表前面。
- `WorkbenchCard` 精简：去掉三个圆形图标按钮，改为卡片底部「管理」按钮弹出操作表（修改备注 / 断开本台 / 删除工作台）；右侧显示「切换」或「使用中」。
- `DeviceWorkbenchPanel` 标题改为「当前工作台项目」，副标题显示工作台名与项目数；项目改为独立浅色卡片，操作按钮更紧凑。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）；H5 预览确认工作台卡片与项目面板顺序、管理入口与状态显示正常。

## 2026-12-26 字体大小统一（1.0.4 / 144，未发布）

- 全部 `font-size` 统一使用设计令牌，不再混用 `20rpx`–`30rpx` 等硬编码字号；令牌补齐为 `--text-2xs: 11px`、`--text-xs: 12px`、`--text-sm: 13px`、`--text-base: 14px`、`--text-md: 16px`、`--text-lg: 18px`、`--text-xl: 24px`。
- 修复 3 处引用未定义 `--text-md` 的样式（Markdown 二级标题、输入框、会话头部标题）。
- 字号映射：徽标 18rpx→2xs；20–22rpx→xs；23–25rpx→sm；26–28rpx→base；30rpx→md。
- 已同步递增版本到 **1.0.4 / versionCode 144**（`manifest.json`、`package.json`、`package-lock.json`）；尚未打包发布。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。

## 2026-12-26 1.0.3 WGT 已发布

- 通过 HBuilderX CLI 制作 `__UNI__99DA4AF__20261226__v143.wgt`（versionCode 143 / versionName 1.0.3，大小 1,198,509 字节，sha256 `a2333df10c99e280bedc88d0e9db15cc381b7984b1cf52d42ec667f70044073d`）。
- 已上传到 ECS `/www/workbench/releases/__UNI__99DA4AF/android/`，`latest.json` 追加 `wgt` 字段（APK 主版本保持 1.0.2 / 142），旧清单备份为 `latest-1.0.2-<时间>.json`。
- 已验证：`GET /cp/v1/apps/__UNI__99DA4AF/releases/latest?platform=android` 返回 `wgt=1.0.3/143`，WGT 下载地址 HEAD 200 且长度一致。
- 1.0.2 APK 已包含 `wb-secure-store`、拍照与 `Fingerprint` 原生模块，本次 JS/CSS 改动可直接通过 App 内「检查更新」安装 WGT，无需重新打 APK。

## 2026-12-26 首页重复任务修复（1.0.3 / 143，未发布）

- 原因：桌面任务上报用 `sessionId:updatedAt` 作为 taskId，而 `updatedAt` 会随会话活动变化；同一轮里换了 taskId 后旧快照一直停在 running，首页就出现同一会话两条运行中、最近完成也有重复。
- 桌面端改为 `taskId = sessionId`；控制面在任务事件写入时清理同一工作台+会话的其他 taskId 旧行，并新增 `0010_cleanup_duplicate_tasks.sql` 清理历史重复快照。App 现有首页任务流每 5 秒读取快照，服务端部署后重复项会自动消失。
- 桌面端改动需重启应用/DSH 后生效。

## 2026-12-26 移除消息长按菜单（1.0.3 / 143，未发布）

- 去掉会话消息长按菜单（复制文字 / 引用回复 / 重新发送）及对应 `@longpress` 事件、`handleMessageAction`、`copyText`、`quoteText`、`confirmResend`。
- 同步移除输入框的引用插入能力（`ChatComposer.insertQuote` 与 `quoteDraft` 依赖）；代码块自带的「复制」按钮保留。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。

## 2026-12-26 真机反馈修复（1.0.3 / 143，未发布）

- 「我的」页通知设置移到二级页「通知设置」（`pages/settings/notify/index.vue`），我的页新增入口，退出登录下方不再直接铺开通知开关。
- 工作台页只展示识别出项目类型的条目，过滤 `kind` 为空和 `other` 的夹具/未识别条目（`utils/workbench-project.ts`，2 项测试）。
- 首页标题改用小号标题样式（18px），不再使用 24px。
- 修复安装打开弹出「打包时未添加 push 模块」：仅在原生 `plus.push` 存在时才调用 `getPushClientId` / `onPushMessage` / `createPushMessage`；没有推送模块时本地通知退化为页内提示（`utils/push.ts` 补测试）。
- 修复点击语音后立即停止一直显示「正在识别语音」：开始后 500ms 内停止直接取消并提示「说话时间太短」；停止录音增加 3 秒超时与清理，避免卡在识别中（`voice-input` 补超时测试）。
- 已同步递增版本到 **1.0.3 / versionCode 143**（`manifest.json`、`package.json`、`package-lock.json`）；下次云打包发布使用该版本。
- **验证**：App `npm run check` 通过（57 个测试文件 270 项 + H5 构建）；本地 H5 预览验证「通知设置」二级页可进入、我的页入口正确、首页标题为 18px。

### 同日审计修复（1.0.3 / 143）

- 应用锁补齐到所有二级页：team、team-projects、team-activity、work-items、queued-tasks、schedules、preview、settings/notify 均挂载 `AppLockOverlay` 并在 `onShow` 同步锁定态。
- 系统推送与本地通知仅当原生 `plus.push` 存在时才调用推送 API；无推送模块时本地通知退化为页内提示（修复启动「未添加 push 模块」弹窗）。
- 录音增加自动结束/出错回调（`setVoiceIdleHandlers`）：60 秒自动停止会自动转写，权限失败会复位录音态；快速停止与 3 秒超时保护保留。
- 任务流使用服务端 `tasks` 快照作为基线（重启后无新事件也能恢复跨工作台任务），且首次加载/重启不再把历史任务当成新变化弹通知。
- 本地通知 payload 补 `workbenchId`，点击本地通知与系统推送共用工作台切换逻辑。
- 退出登录前注销推送客户端（`unregisterPushDevice`）；发件箱超过 20 条时保留最新消息；`work_item.update` 写入审计；移除 `team-activity` 文件末尾误入的补丁标记。
- 未修（记录在 [audit-2026-12-26.md](audit-2026-12-26.md)）：发送/离线队列缺少稳定 requestId 幂等键；图片引用缓存无上限；删除工作台未包事务。
- **验证**：App `npm run check` 通过（57 个测试文件 272 项 + H5 构建）。

## 2026-12-26 1.0.2 已云打包并发布

- 通过 HBuilderX CLI `cli pack`（Android 云端证书，包名 `com.workbench.remote`）云打包成功：`__UNI__99DA4AF__1.0.2.apk`，大小 15,866,855 字节，sha256 `fa29a6a077ea496eaeeb0d6bd7c058c67d60a8dd3c7cad78699724bbb3c7c02d`。
- APK 已上传到 ECS `/www/workbench/releases/__UNI__99DA4AF/android/`，`latest.json` 已更新为 `1.0.2 / 142`（旧清单备份为 `latest-1.0.1-<时间>.json`，移除了已失效的旧 `wgt` 字段）。
- 已通过控制面接口验证：`GET /cp/v1/apps/__UNI__99DA4AF/releases/latest?platform=android` 返回 1.0.2/142，APK 下载地址 HEAD 200 且长度一致。
- 本版包含会话页受阻目标收起、安全存储/拍照/Fingerprint 原生模块、团队协作、离线任务队列等改动；真机验收与系统推送配置（UniPush + `CP_PUSH_ENDPOINT`）仍待完成。

## 2026-12-26 受阻目标不再常驻会话页

- 会话底部目标卡片只保留 `active` / `paused`；`complete` 与 `blocked` 都视为终态收起，不再一直显示在输入框上方。
- 目标为 `blocked` 时同样停止空闲目标轮询；`session-goal` 测试改为验证 paused 保留、blocked 收起。
- **验证**：App `npm run check` 通过（56 个测试文件 266 项 + H5 构建）。

## 2026-12-26 团队动态（审计日志）（未发布）

- 团队成员页右上角新增「团队动态」入口（仅所有者/管理员可见），打开 `pages/team-activity/index.vue`：展示成员、项目、工作项、离线任务等动作的中文标签、操作人、时间与目标 id。
- 新增 `fetchTeamAudit` API、`utils/team-audit.ts`（动作标签与操作人名称）及 2 项测试。
- 依赖控制面部署 `GET /cp/v1/orgs/:id/audit`（已部署）；普通成员无权查看（403）。
- **验证**：App `npm run check` 通过（56 个测试文件 266 项 + H5 构建）；控制面共 46 项测试通过。未做真机验收，未发布。

补充：团队动态的目标类型显示中文（成员/项目/工作项）；控制面删除工作项评论的审计补上 `orgId`，使该类记录也能出现在组织审计里；`team-audit` 测试增加 1 项（共 267 项）。

补充（同日 H5 预览）：实际走通工作项「提交评审 → 通过评审 → 已完成」与团队动态页展示（评审通过/提交评审/创建工作项/创建项目/添加成员等记录）；给 `auth.register`、`auth.login`、设备/工作台/配对相关审计动作补上中文标签。

## 2026-12-26 会话发送链路契约测试（未发布）

- 新增 `pages/session/__tests__/session-send.test.ts` 11 项：纯文本发送、斜杠命令、草稿会话创建与模型/权限写回、图片+文档上传与回执、附件超限、附件读取失败不建空会话、电脑离线排控制面队列、控制面不可达退回发件箱并手动重试、会话失效恢复输入、子智能体只读/续聊、父会话与子智能体停止。
- `useSessionSend` 的失败/停止提示统一走 `options.toast`，不再直接依赖全局 `uni.showToast`，便于测试与页面复用。
- **验证**：App `npm run check` 通过（55 个测试文件 264 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 按工作台订阅本地提醒（未发布）

- 通知设置新增「按工作台提醒」：列出本机已绑定工作台，可逐台关闭本地提醒；`NotifySettings.mutedWorkbenchIds` 持久化并去重/过滤非法项（最多 50 个）。
- 任务流提醒（跨工作台）、前台会话完成提醒、待处理提醒都会带上 `workbenchId`，被静音的工作台不再弹本地通知。
- `local-notify` 新增 `isWorkbenchMuted` 与 1 项测试（共 253 项）。
- **限制**：只作用于本地通知；系统推送的免打扰与按设备订阅仍需在推送网关/服务端偏好实现。
- **验证**：App `npm run check` 通过（54 个测试文件 253 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 通知免打扰时段（未发布）

- 本地通知设置新增「免打扰时段」开关与开始/结束时间（`picker mode="time"`，默认 22:00–08:00），时段内 `notifyLocal` 静默不弹通知；支持当天与跨零点，开始=结束视为未设置。
- `local-notify` 增加 `isQuietTime` 与 2 项测试（共 252 项）。
- **限制**：只作用于本地通知（待处理/完成/任务流提醒）；系统推送的免打扰需在推送网关或后续服务端偏好里实现。
- **验证**：App `npm run check` 通过（54 个测试文件 252 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 1.0.2 发布说明

- 新增 [release-1.0.2.md](release-1.0.2.md)：汇总 1.0.2 变更、发布步骤（HBuilderX 云打包 APK → 上传 ECS → 更新 latest.json）与真机验收清单。
- 线上当前为 APK 1.0.0（137）/ WGT 1.0.1（141）；本版含 `wb-secure-store`、拍照、`Fingerprint` 原生改动，必须重新打 APK，不能只发 WGT。
- **验证**：`npm run build:app` 资源构建通过；`npm run check` 通过（54 个测试文件 250 项 + H5 构建）。

## 2026-12-26 工作项按状态筛选（未发布）

- 工作项页列表上方新增「全部 / 待办 / 进行中 / 待评审 / 已完成」筛选条，筛选结果为空时提示「没有符合条件的任务」。
- 纯函数 `filterWorkItems` 与 1 项测试。
- **验证**：App `npm run check` 通过（54 个测试文件 250 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 H5 预览验证：项目编辑与工作项编辑

- 用本地控制面（临时 PGlite 库）与 H5 开发服务实际验证：展开团队项目详情 →「编辑项目」修改名称并保存，列表与详情同步更新；进入工作项页 →「编辑」修改标题并保存，负责人 `preview-member` 保持不变。
- 预览用临时 `.env`、`.data/pglite-preview` 已清理，服务已停止。

## 2026-12-26 团队项目编辑（未发布）

- 团队项目详情新增「编辑项目」（组织成员或 editor 分享可见）：可修改项目名称、Git 地址与默认分支，保存调用 `PATCH /cp/v1/projects/:id` 后刷新列表与详情。
- 纯函数 `buildProjectEditPayload`：清空 Git 地址按 `null` 提交，默认分支留空不提交；补充 1 项测试。
- **验证**：App `npm run check` 通过（54 个测试文件 249 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 工作项编辑与重新分配（未发布）

- 工作项页新增「编辑」：可修改标题、描述与负责人（从组织成员里重新选择），保存调用 `PATCH /cp/v1/work-items/:id`。
- 分享用户拿不到组织成员列表时不提交负责人字段，避免把已有负责人清空；对应纯函数 `buildWorkItemEditPayload` 与 1 项测试。
- **验证**：App `npm run check` 通过（54 个测试文件 248 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 H5 预览验证与修复

- 用本地控制面（8799，PGlite 临时库）与 `npm run dev:h5 -- --port 5180` 在后台预览里实际走通：登录、团队成员（添加成员）、团队项目（创建项目、展开权限/分享）、工作项（创建、评论）与离线任务队列空态。
- 修复预览中发现的两处问题：
  - 工作项待办状态同时显示两个「开始」按钮，已删除重复按钮；
  - 首页「我的团队任务」原先只在工作台连接成功分支里渲染，已移到分支外，工作台未连接/未配对时也能看到并进入。
- 预览用临时控制面 `.env` 与 `.data/pglite-preview` 已清理，相关服务已停止；控制面正式部署未受影响。
- **验证**：App `npm run check` 通过（54 个测试文件 246 项 + H5 构建）。未做真机验收，未发布。

补充（同日第二轮预览）：实际走通「我的」页入口与团队页导航；用临时账号+工作台在控制面创建离线任务，验证离线任务队列页能展示排队任务、过期时间，并通过确认弹窗取消任务（状态变为已取消、取消按钮消失）。首页未完成工作项筛选抽成 `activeMyWorkItems`（`work-item` 测试增加 1 项，共 247 项）。预览服务与临时文件已清理。

## 2026-12-26 会话页发送链路拆分（未发布）

- 会话页的发送、停止与发件箱拆到 `pages/session/useSessionSend.ts`（命令分流、草稿会话创建、附件预校验与上传、失败恢复输入区、电脑离线排队/本机发件箱、停止子智能体或父轮），`index.vue` 从 1503 行降到 1199 行。
- 发送辅助纯函数拆到 `pages/session/send-helpers.ts`：图片/文档展示文本、附件 20 MB 上限、离线排队条件，并新增 4 项测试。
- **验证**：App `npm run check` 通过（54 个测试文件 246 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 首页「我的团队任务」（未发布）

- 首页新增「我的团队任务」区块：已登录时调用 `GET /cp/v1/work-items/mine`，展示分配给我或我创建、未完成的前 5 条工作项（标题、项目名、状态、未分配标记），点击进入对应项目的工作项页。
- 控制面未升级或离线时静默隐藏该区块，不影响首页其他内容。
- **验证**：App `npm run check` 通过（53 个测试文件 242 项 + H5 构建）；控制面共 43 项测试通过并已部署。未做真机验收，未发布。

## 2026-12-26 工作项评论（未发布）

- 工作项页新增评论：每个工作项可展开评论区，查看作者/时间/内容；可编辑成员可发送评论，作者本人或组织所有者/管理员可删除评论，只读分享只能查看。
- 新增 `api/work-items.ts` 评论接口与 `canDeleteWorkItemComment` 权限判断（`work-item` 测试增加 1 项）。
- 依赖控制面部署 `/cp/v1/work-items/:id/comments` 系列接口与 `0008` 迁移（已部署）。
- **验证**：App `npm run check` 通过（53 个测试文件 242 项 + H5 构建）；控制面 `test/work-item-comments.test.ts` 1 项、共 43 项测试通过。未做真机验收，未发布。

## 2026-12-26 更新体验增强（未发布）

- 更新失败弹窗支持「重试 / 稍后」：APK/WGT 下载、校验、安装失败都可直接重试当前更新（安装失败重试安装，下载/校验失败重新下载）。
- 从后台回到前台时静默检查更新，6 小时内不重复自动检查（`utils/update.ts`，3 项测试）；冷启动仍走原来的延迟检查。
- 最近一次成功查询版本的时间写入本机 `workbench.update.lastCheck.v1`。
- **验证**：App `npm run check` 通过（53 个测试文件 241 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 离线任务队列（未发布）

- 新增 `api/queued-tasks.ts`、`utils/queued-task.ts`（3 项测试）和「我的 → 离线任务队列」页面：列出账号下的离线任务（工作台/会话/提示词/状态/过期时间），排队中的任务可取消，展示失败原因。
- 会话发送失败的纯文本消息（已有会话、无附件、非草稿新建）会优先排到控制面离线队列；控制面也不可达时退回本机发件箱。电脑上线后桌面端领取并按 `requestId=任务 id` 执行一次。
- 依赖控制面部署 `/cp/v1/queued-tasks` 系列接口与 `0007` 迁移，以及桌面端新版本执行器（需重启应用）。
- **验证**：App `npm run check` 通过（52 个测试文件 238 项 + H5 构建）；控制面 `test/queued-tasks.test.ts` 2 项、共 42 项测试通过；桌面端 `queued-task-runner` 2 项通过。未做真机验收，未发布。

## 2026-12-26 发布前状态：控制面已部署、App 资源构建通过

- 控制面已于 2026-12-26 部署到 ECS（含任务流、推送、团队、项目与工作项路由及 0004–0006 迁移），`/health` 200，OpenAPI 已含新接口；详见 workbench-server 交接。ECS 未配置 `CP_PUSH_ENDPOINT`，系统推送暂时静默跳过。
- App 当前版本 1.0.2（versionCode 142），`npm run build:app` 资源构建通过；`npm run check` 通过（51 个测试文件 235 项 + H5 构建）。
- **尚未完成**：桌面端重启（加载新桥/网关插件与任务上报器）、HBuilderX 打包新 APK（含 `wb-secure-store`、拍照与 `Fingerprint` 原生改动）、WGT 发布、真机验收。

## 2026-12-26 团队工作项分配与评审（未发布）

- 新增 `api/work-items.ts`、`utils/work-item.ts`（状态标签与可用操作判断，3 项测试）和 `pages/work-items/index.vue`；团队项目详情新增「查看 / 分配」入口。
- 工作项页：组织成员/编辑可创建任务（标题、描述、从组织成员里选负责人）、开始/放回待办、提交评审；组织所有者/管理员可通过或退回（退回必须填写意见）并归档；展示负责人、状态与评审意见。
- 依赖控制面部署 `/cp/v1/projects/:projectId/work-items`、`/work-items/:id` 系列接口与 `0006` 迁移；目前尚未与桌面工作台任务/会话联动，也没有工作项评论/附件。
- **验证**：App `npm run check` 通过（51 个测试文件 235 项 + H5 构建）；控制面 `test/work-items.test.ts` 1 项、共 40 项测试通过。未做真机验收，未发布。

## 2026-12-26 系统推送接入（未发布）

- 新增 `services/push.ts` 与 `utils/push.ts`：App 启动/回到前台且已登录时，若运行时有 `uni.getPushClientId` 则取 cid 并登记到控制面 `POST /cp/v1/push/devices`；监听 `uni.onPushMessage` 的 click，按 payload 里的 `workbenchId` 切换绑定并打开对应会话。
- 解析点击 payload 时兼容对象/JSON 字符串与 `data.payload` 嵌套（`utils/push.ts` 3 项测试）；本地通知设置说明更新为“锁屏推送需在打包时启用 UniPush，并在控制面配置 CP_PUSH_ENDPOINT”。
- **限制**：仓库未改 `manifest.json` 的推送模块，打包 APK 前需在 HBuilderX 启用 UniPush 2.0；控制面需部署 `0005_push_devices` 并配置 `CP_PUSH_ENDPOINT`/`CP_PUSH_TOKEN`，由部署方接好 UniPush 云函数或自建推送代理。未启用时 App 自动跳过，继续使用本地通知。
- **验证**：App `npm run check` 通过（50 个测试文件 232 项 + H5 构建）；控制面 `test/push.test.ts` 2 项、共 39 项测试通过。未做真机推送验收，未发布。

## 2026-12-26 团队项目与分享（未发布）

- 新增 `api/projects.ts` 与「我的 → 团队项目」页面（`pages/team-projects/index.vue`）：列出组织项目与分享给我的项目，创建项目（名称/Git 地址/默认分支），展开查看权限与分享列表；组织所有者/管理员可按账号分享为「只读/可编辑」、取消分享、归档项目。
- 新增 `utils/team-project.ts`（角色标签、管理/编辑权限判断）与 3 项测试。
- 依赖控制面部署 `/cp/v1/projects` 系列接口；目前项目只是控制面协作条目，尚未和桌面工作台本地项目同步，也没有任务分配与评审流程。
- **验证**：App `npm run check` 通过（49 个测试文件 229 项 + H5 构建）；控制面 `test/projects.test.ts` 1 项、共 37 项测试通过。未做真机验收，未发布。

## 2026-12-26 语音输入（未发布）

- 桌面桥新增 `POST /speech/transcribe`（网关代理）：接收 base64 录音（aac/mp3/wav，≤8 MB）；非 wav 用 FFmpeg（`PERSON_WORKBENCH_FFMPEG` 或 PATH）转 16k 单声道 WAV，再交给 DSH `speechToText.resolve/transcribe`；未启用语音识别返回 503 `speech_unavailable`，缺 FFmpeg 返回 503 `ffmpeg_unavailable`。
- App 新增 `services/voice-input.ts`：`uni.getRecorderManager` 录音（aac / 16k / 单声道 / 最长 60 秒），`plus.io.FileReader` 读 base64；H5/无录音能力时隐藏语音按钮。
- 输入框工具栏新增麦克风按钮（非 `simple` 模式）：点一下开始录音、再点一次结束并转写，识别结果填入输入框；离线、发送中、识别中禁用；离开页面或发送时取消录音。
- **限制**：桌面端 DSH 必须启用 `speechToText` 并配置可用识别 provider；非 wav 需要本机 FFmpeg；当前语言提示固定 `zh`；未做真机验证。
- **验证**：App `npm run check` 通过（48 个测试文件 226 项 + H5 构建）；桌面端 bridge 路由 12 项、gateway 路由 19 项通过。未发布。

## 2026-12-26 团队成员管理（未发布）

- 新增 `api/team.ts`：读取组织成员、按用户名添加成员、修改角色、移除/退出。
- 「我的」新增「团队成员」入口（`pages/team/index.vue`）：展示组织名、我的角色与成员列表；所有者/管理员可添加成员（成员/管理员）并调整角色或移除，管理员不能操作其他管理员与所有者；普通成员只能查看或退出组织。
- `api/http.ts` 的 `RequestMethod` 增加 `PATCH`（uni 类型声明缺 PATCH，调用处做了类型收窄）。
- 依赖控制面部署 `/cp/v1/orgs/:id/members` 系列接口；当前只做成员管理，项目共享、任务分配与组织数据隔离待后续。
- **验证**：App `npm run check` 通过（47 个测试文件 224 项 + H5 构建）；控制面 `test/team.test.ts` 2 项、共 36 项测试通过。未做真机验收，未发布。

## 2026-12-26 拍照直发（未发布）

- `wb-attachments` 插件新增 Android `capturePhoto`：调系统相机（`ACTION_IMAGE_CAPTURE` 缩略图方式，不申请 CAMERA 权限、不向相机暴露 file://），结果写入私有缓存 `wb-import-camera-*.jpg`；鸿蒙端返回「暂不支持应用内拍照」。
- `attachment-picker` 新增 `chooseCameraPhoto()`（H5 退回普通选图）；`ChatComposer` 的「+」菜单新增「拍照」，沿用图片上传/预览/发送链路；`icons.ts` 增加 camera 图标。
- 限制：缩略图方式画质较低；原生改动需要重新打 APK 才生效；未做真机验证。
- **验证**：App `npm run check` 通过（46 个测试文件 220 项 + H5 构建）；附件测试新增拍照用例。

## 2026-12-26 会话页图片/改动摘要拆分（未发布）

- 图片缓存、缩略图登记、系统看图器预览移到 `useSessionImages.ts`；每轮文件改动摘要的拉取/缓存/挂载位置移到 `useSessionChanges.ts`（并发 3、按 seq 去重）。
- 会话页继续精简，保留时间线合并、发送、连接与布局职责；新增 `session-changes` 测试（2 项）。
- **验证**：App `npm run check` 通过（46 个测试文件 219 项 + H5 构建）。未做真机验收，未发布。

## 2026-12-26 定时任务（未发布）

- 会话「…」菜单新增「定时任务」：打开 `pages/schedules/index.vue`（目标会话来自 URL），可创建每天/每周/每隔 N 分钟/延迟一次的任务，填写要发送到会话的提示词；列表支持暂停/恢复、立即执行、删除，显示下次执行时间与上次结果。
- `api/gateway.ts` 新增 `listGatewaySchedules / createGatewaySchedule / updateGatewaySchedule / deleteGatewaySchedule`；`utils/schedule.ts` 负责调度描述与时间格式化（4 项测试）。
- 后端依赖桌面桥/网关新路由（任务文件 `remoteDir/schedules.json`，桥每 30 秒检查到期任务，以 queue 模式 prompt 到目标会话）；**仅 DSH 运行期间执行，没有执行前二次确认**；时间按桌面本地时区。
- **验证**：App `npm run check` 通过（45 个测试文件 217 项 + H5 构建）；桌面端桥/网关相关测试通过。未做真机验收，未发布。

## 2026-12-26 手机短时预览（未发布）

- 设备页正在运行的服务新增「手机预览」按钮：调用桌面网关 `POST /preview/open`（只允许正在运行的服务端口），弹出操作表选择「在应用内打开预览」或「复制预览地址」。
- 新增页面 `pages/preview/index.vue`（`<web-view>`），只接受 `http(s)` 地址并校验 URL；预览地址由桌面网关签发，默认 10 分钟过期。
- **限制**：手机需与电脑在同一局域网（或能访问电脑局域网 IP），蜂窝网络不可用；预览代理不转发 WebSocket，Vite HMR 不可用但页面可加载；过期后回到 App 重新打开。
- 依赖桌面端 `dsh-remote-gateway` 新版本（需重启 DSH 引擎）并放行 Windows 防火墙 8793 端口。
- **验证**：App `npm run check` 通过（44 个测试文件 214 项 + H5 构建）；桌面端 gateway 测试 20 项通过。未做真机局域网验收，未发布。

## 2026-12-26 仅断开本台电脑（按工作台撤销授权）（未发布）

- `api/workbenches.ts` 新增 `revokeWorkbenchGrant(workbenchId, deviceId)`（`DELETE /cp/v1/workbenches/:workbenchId/devices/:deviceId`）。
- 「工作台」卡片新增断开按钮与确认弹窗：只撤销本机对这台工作台的授权并清掉本地绑定，工作台仍保留在账号下，之后可在「账号下的工作台」重新连接；其他手机和其他工作台的授权不受影响。授权已被撤销/工作台已删除（404）时仍清理本地绑定，避免留下死绑定。
- 依赖控制面部署新路由；桌面端心跳拿到 `revokedDeviceIds` 后会清掉本机令牌，网关 5 秒复检会关闭旧的 follow 长连接。
- **验证**：App `npm run check` 通过（44 个测试文件 214 项 + H5 构建）；控制面 `test/device-grant.test.ts` 1 项、共 34 项测试通过。未做真机验收，未发布。

## 2026-12-26 任务按轮次拆分、关于页更新说明与版本 1.0.2（未发布）

- 桌面任务上报器 `taskId` 从 `sessionId` 改为 `${sessionId}:${updatedAt}`（桥的 `updatedAt` 即最后一次提问时间）：同一会话多轮任务各自保留快照，下一轮提问生成新任务；等待/运行/完成状态仍作用于当前轮。App 首页的最近完成会自然出现同一会话的多轮任务。
- 「我的 → 关于 Workbench」改为读取最新发布记录，展示当前版本、最新版本与更新说明（不触发下载）；无发布记录或请求失败时给出可读提示。
- 版本号：`src/manifest.json` 的 `versionName` 1.0.2、`versionCode` 142，`package.json` 与 `package-lock.json` 同步为 1.0.2。**未打包 APK/WGT**；本次包含新原生插件 `wb-secure-store` 与 `Fingerprint` 模块，必须重新打 APK。
- **验证**：App `npm run check` 通过（`vue-tsc`、44 个测试文件 214 项、H5 构建）；桌面端 `tsc -p tsconfig.node.json` 与 `task-publisher` 3 项通过。

## 2026-12-26 跨工作台任务流（未发布）

- 新增 `api/tasks.ts`：`fetchTaskFeed` 读取控制面 `/cp/v1/tasks`（游标 + 当前任务快照）。
- 新增 `stores/task-feed.ts`：前台每 5 秒按游标拉取，事件按 seq 去重、同任务只保留最新状态；游标按账号存本机；`resetTaskFeed` 在退出/切换账号时清空。非当前工作台的完成/失败/等待状态会触发本地通知（当前工作台仍由本地轮询与 attention 负责，避免重复）。
- 首页优先使用服务端任务快照展示跨工作台的待处理/执行中/最近完成；服务端未升级或离线时退回当前工作台的会话推导。点击其他工作台的任务会先切绑定再打开会话。
- 新增 `utils/task-feed.ts`（事件合并、状态分类、变化检测）与测试 `task-feed`（4 项）。
- 依赖：控制面需部署 0004 迁移与 `/cp/v1/tasks`，桌面端需运行任务事件上报器；否则首页自动退回旧逻辑。
- **验证**：`npm run check` 通过（`vue-tsc`、44 个测试文件 214 项、H5 构建）。未做真机验收，未发布。

## 2026-12-26 子智能体续聊、宽屏适配与长会话离屏渲染（未发布）

- 子智能体页：`continuable` 子智能体不再整页只读，输入框只保留文本发送与停止；发送走桥 `POST /sessions/:parent/subagents/:child/prompt`，停止走 `.../interrupt`；`one-shot` / `unknown` 仍只读。子智能体页隐藏附件、模型/权限 chip 与斜杠命令（`ChatComposer` 新增 `simple` / `disableCommands`）。
- 桥/网关新增上述两条路由：校验子智能体属于父会话、只允许 `continuable` 继续对话，错误映射 `not_resumable`。
- 桥路由错误处理保留 DSH 领域错误的 409 与原始 code（例如 `session/steer-unavailable`），手机端可准确提示“当前轮已不接受插队”。
- 新增 `styles/responsive.scss`：≥768px 内容居中限宽，底栏/会话区/输入区收窄、弹层限宽；≥1200px 进一步放宽。
- 时间线消息增加 `content-visibility: auto`，长会话离屏消息跳过布局与绘制。
- **验证**：App `npm run check` 通过（`vue-tsc`、43 个测试文件 210 项、H5 构建）；桌面端 `node --check`、bridge `router.test.mjs`（10 项）与 gateway `router.test.mjs`（16 项）通过。未做真机验收，未发布。

## 2026-12-26 离线只读缓存、弱网待发送与目录拆分（未发布）

- 离线缓存 `services/offline-cache.ts`：会话列表按工作台缓存（最多 80 条，运行中不缓存），时间线按会话缓存最近 40 条（text/reasoning/result/arguments 截断 2000 字）。会话列表、首页、会话页在请求失败且无数据时退回本机缓存并显示缓存时间；会话页连接恢复后自动重新拉取；`markRefreshSuccess` 清掉离线标记。
- 弱网发件箱 `services/outbox.ts`：纯文本消息因网络/可重试错误发送失败时进入待发送列表，**不会自动重放**；输入框上方显示「有 N 条消息未发送」，可逐条手动重试或清空当前会话的待发送；带附件或草稿会话失败仍恢复输入区。
- 会话页拆分：模型/权限目录、两级选择器、斜杠命令目录移到 `useSessionCatalogs.ts`；页面继续承担时间线、发送、连接与布局。发送函数改为返回是否成功，供发件箱判断是否移除。
- 新增测试：`offline-cache`（3）、`outbox`（3）。
- **验证**：`npm run check` 通过（`vue-tsc`、43 个测试文件 210 项、H5 构建）。未做真机验收，未发布。

## 2026-12-26 设备页运行管理、只读 Diff 验收与退回修改（未发布）

**桌面端（`person-workbench` 插件，需重启 DSH 引擎生效）**

- `dsh-remote-bridge` 新增：
  - `GET /workbench/state`：本机开发工作台状态摘要（项目、服务状态、最近 10 个构建任务，构建输出截断 4000 字）。
  - `POST /workbench/action`：只接受 `start/stop/build/restart` + 项目 id；`restart` 先停后起。经本机回环调用 `/dsh-dev-workbench/*`，不暴露环境变量。
  - `GET /workbench/logs`：某个项目的服务日志增量。
  - `GET /sessions/:id/changes/:seq/diff/:index`：`workspaceChanges.diff` 只读对比；hunk 最多 4000 行并标记 `truncated`。
- `dsh-remote-gateway` 代理以上路由；bridge/gateway 路由测试已补。

**App**

- 「工作台」页新增本机工作台面板：项目服务状态（运行中/启动中/已停止/异常）、启动/停止/构建/重启（均有二次确认）、最近构建状态与输出、服务日志；5 秒轮询，离线时保留上一帧。
- 改动清单卡片每个文件可点开只读 Diff（`ChatDiffViewer.vue`：+/- 着色、hunk 头、二进制/过大/截断提示）。
- 改动卡片底部新增「验收通过」（仅本地标记，不自动提交或部署）与「退回修改」（填写意见后作为消息发回会话）。
- 新增 `DeviceWorkbenchPanel.vue`、`ChatDiffViewer.vue`；`gateway.ts` 增加设备页与 diff 接口。
- **验证**：App `npm run check` 通过（`vue-tsc`、41 个测试文件 204 项、H5 构建）；桌面端 `node --check` 与 bridge/gateway 路由测试通过。未做真机验收，未发布。

## 2026-12-26 首页、本地通知与应用锁跨页同步（未发布）

- 新增「首页」一级 Tab（Shell 默认落地页）：设备卡（当前工作台在线状态 + 多设备快速切换）、待处理（提问/授权，带会话名）、执行中、最近完成（5 条）。数据来自网关会话列表与全局 attention 轮询；纯函数在 `utils/home-overview.ts`。
- 本地通知：`services/local-notify.ts` 用 `uni.createPushMessage`（H5/旧基座退化为页内 toast）。新待处理事项、会话从运行中变为完成时提醒；设置项有总开关、待处理提醒、完成提醒、隐藏通知内容；点击通知带 `sessionId` 时直接打开对应会话；前台 `stores/task-watcher.ts` 每 8 秒轮询会话运行态。
- **限制**：应用被系统杀进程后无法自行提醒，真正的锁屏推送仍需接入系统推送通道（服务端 + 厂商通道）；当前通知只在应用存活时可用。
- 应用锁锁定态持久化到本机标记，跨页面 webview 同步；Shell 与会话页 `onShow` 重新同步锁定态。
- 新增测试：`home-overview`（3）、`local-notify`（2）。
- **验证**：`npm run check` 通过（`vue-tsc`、41 个测试文件 204 项、H5 构建）。未做真机验收，未打 WGT/APK。

## 2026-12-26 外观、消息操作、常用语与安全加固（未发布）

**外观**

- 新增 `styles/theme.scss`：浅色/深色/跟随系统；Shell、会话页、登录页根节点挂 `.theme-dark` / `.theme-light` 与 `.font-small|normal|large`。半透明白底、暖色提示等改为 `--surface-translucent` / `--surface-glass` / `--surface-ghost` / `--warm-*` 变量，深色下图标按 tone 反白或提亮。
- 「我的」新增主题（跟随系统/浅色/深色）与字体大小（小/标准/大）；App 端各页面独立 webview，页面 `onShow` 会重读本机偏好。

**会话**

- 消息气泡长按：复制文字、引用回复（最多 6 行引用前缀）、用户消息可重新发送（确认后走发送链路）。
- 图片预览改用 `uni.previewImage`（双指缩放、保存到相册），不可用时回退页内大图。
- 输入框“+”菜单新增常用语与粘贴：常用语可点选填入、把当前输入存为常用语（最多 12 条、单条 120 字）、长按删除；粘贴读取剪贴板追加到输入框。

**安全**

- 新增 `src/uni_modules/wb-secure-store` UTS 插件：Android Keystore AES-GCM 加密后把密文放 SharedPreferences；HarmonyOS 暂回退普通存储。登录态与设备私钥迁移到安全存储，旧明文对象自动迁移并清理；旧基座/H5 自动退回普通存储。
- 应用锁：4-6 位数字 PIN（只存加盐 SHA-256），可选指纹解锁；冷启动与后台超过 30 秒自动锁定；锁定页支持退出登录；「我的」里设置/关闭/切换指纹。`manifest.json` 增加 `Fingerprint` 模块。
- 退出/切换账号清理当前账号的本地草稿。
- **发布注意**：新增原生插件与 `Fingerprint` 模块，下一次发布必须重新打包 APK（WGT 不能带新原生插件）。
- 新增测试：`appearance`（2）、`app-lock`（2）、`quick-phrases`（2）、`secure-storage`（3）。

**验证**：`npm run check` 通过（`vue-tsc`、39 个测试文件 199 项、H5 构建）。未做真机验收，未打 WGT/APK。

## 2026-12-26 会话页可靠性修复 + 会话列表搜索/置顶/多选归档（未发布）

**会话页（对应审计 H-1/H-2/H-3、M-1/M-2/M-3、L-1/L-2/L-3）**

- H-1：`useSessionFollow` 增加页面级看门狗：运行中 25 秒无业务事件主动 `refresh(true)`，8 秒复查；连续两次没有结果、或刷新拿到新数据但流一直不推事件时，重连 SSE 并恢复轮询。传输层 45 秒空闲超时保留，作为连心跳都收不到时的第一道防线。
- H-2：`refresh` 连续失败 2 次才置离线，显示「连接已断开，正在重试…」横幅并启动探测；刷新成功立即恢复绿点。
- H-3：state/timeline/发送/停止遇到 404 + 会话不存在时标记会话失效：停止轮询、保留已读内容、禁用输入并给「返回列表」；旧网关缺路由的 404 不会误判（`session-error.ts`）。
- M-1：草稿会话先把附件大小校验和读取做完再创建会话；失败时提示「会话已创建，但发送失败」。
- M-2：`useSessionQueue` 只在运行中/发送中/有排队消息时 2.5 秒轮询；空闲但目标未完成时 8 秒只对目标；不再因为已完成待办常驻轮询；轮次结束再对一次后停表。
- M-3：每轮改动摘要最多 3 个并发拉取。
- L-1：命令执行成功补一次 `refresh(true)`；L-2：命令面板打开时按需刷新命令目录（60 秒缓存）；L-3：时间线合并抽到 `timeline-merge.ts`，本地占位按回显条数逐条消费，连续纯图片消息不会一次全清。
- 新增测试：`session-follow`（4）、`session-error`（4）、`timeline-merge`（4）、`session-queue` 轮询（1）。

**会话列表**

- 搜索：匹配标题/项目名/路径，与项目 chip、状态筛选叠加；无结果时给「清除筛选」。
- 筛选：全部/运行中/未读/收藏，带计数；未读按本机已读基线判断（首次看到会话不标未读，打开后清掉）。
- 长按菜单：置顶/收藏/重命名/多选/删除聊天；置顶排最前；多选模式可批量归档。
- 偏好按工作台绑定存本机（`workbench.sessions.prefs.v1:<bindingId>`）。
- 新增测试：`session-preferences`（5）、`session-filter`（5）。

**验证**：`npm run check` 通过（`vue-tsc`、35 个测试文件 190 项、H5 构建）。未做真机验收，未打 WGT。

## 2026-12-23 WGT 热更新 v141（1.0.1）

**内容**

- 输入框输入 `/` 弹出斜杠命令候选：`/plan`、`/goal`、`/compact` 等，支持前缀过滤、点击填入、方向键切换、Enter 选中、Esc 收起；候选来自 DSH 命令注册表，老桥没有该路由时回退内置三条。
- 修复插队后消息已经发出、排队列表仍残留同一条的问题：队列只展示 `placement === 'queued'` 的条目并按 id 去重，插队成功后本地立即移除再刷新，被拒时提示并重新对齐队列。
- 已完成的目标自动收起，重新进入会话不再显示。

**发布**

- `versionName` 1.0.1，`versionCode` 141。`npm run check` 通过（30 个测试文件 165 项、H5 构建），`npm run build:app` 通过。
- 资源包 `__UNI__99DA4AF__20261223024616__v141.wgt`，1,153,089 字节，sha256 `3ff53e47f1d780bc88530d891bef764c51943170f535ddb96b5b0e5ffc440599`。
- 已上传 ECS `/www/workbench/releases/__UNI__99DA4AF/android/`，`latest.json` 的 `wgt` 已更新为 141，旧清单备份为 `latest-1.0.0-20261223024754.json`。
- 公网接口 `GET /cp/v1/apps/__UNI__99DA4AF/releases/latest?platform=android` 返回 `wgt.versionCode = 141`，下载资源包大小与 sha256 校验一致；APK 主版本保持 137 / 1.0.0。
- 未做真机验收；手机端下次检查更新会提示安装。

## 2026-12-21 插队后消息仍挂在排队列表

**问题**：点「立即插队」后，消息已经出现在会话里，但排队列表还留着同一条；再点插队会提示「当前任务已结束」。

- 原因：DSH 的 `session/state` 队列同时返回 `nextTurn`（`placement: queued`）和 `nextStep`（`steering` / `context`）。插队会把这消息从 `nextTurn` 移到 `nextStep` 并立即投递，所以它仍在快照里，只是状态变成 `steering`。App 没有区分 `placement`，把已插队的行继续渲染成普通排队消息。
- 修复：`useSessionQueue.refreshQueue` 只保留 `placement === 'queued'` 的行并按 id 去重；插队成功后先在本地移除该行再刷新，服务端快照落后也不会再挂出来；`session/steer-unavailable` 时提示「当前轮已不接受插队，消息会按顺序执行」并重新拉队列对齐状态。
- 顺带效果：上下文注入（`placement: context`）不再作为「排队消息」出现在列表里；队列视图为空时轮询也会更早停下。
- 已知取舍：已插队但被步骤挂起的消息不再出现在 App 队列中，也就不能在手机上取消这次插队；桌面端仍可处理。
- 验证：`npm run check` 通过（30 个测试文件 165 项，新增 `session-queue` 4 项），`npm run build:app` 通过。未做真机验收。
- 备注：桌面桥对 `session/steer-unavailable` 这类领域错误目前统一映射成 500 `internal_error`，App 侧靠错误文案兜底；后续可在桥里保留 409 与原始 code。

## 2026-12-21 斜杠命令补全与已完目标收起

**问题**：输入 `/` 没有任何提示，用户不知道有哪些命令可用；目标完成后底部仍一直显示「进行中的目标」。

- 输入框新增命令面板：`src/utils/slash-commands.ts` 负责判断是否处于「选命令」阶段（整段输入只含前导斜杠与命令名，出现空格即进入参数阶段）并按前缀过滤；`src/components/SlashCommandPanel.vue` 展示名称、说明和参数提示。`ChatComposer` 在输入框上方浮出面板，支持点击填入、方向键切换、Enter 选中、Esc 收起；面板打开时点发送键会先补全而不是发出半截 `/go`。
- 命令来源为 `GET /sessions/:id/commands`（`listGatewayCommands`），会话就绪后读取一次；老版本桥没有该路由时回退到内置 `plan`、`goal`、`compact`，面板始终有内容，不会「输入 / 没反应」。
- 同时修复目标卡片：`useSessionQueue` 过滤 `phase === 'complete'`，已完成目标不再展示、也不再触发空闲轮询；`SessionGoalCard` 去掉完成态样式。
- 验证：`npm run check` 通过（29 个测试文件 161 项，含新增 `slash-commands` 5 项和 `session-goal` 4 项），`npm run build:app` 通过。未做真机验收，也未重新打包 WGT。

## 2026-12-17 控制面地址改为打包配置，手机端不设置地址

**问题**：发行包曾在 `.env.production` 写死控制面公网地址，仓库不应提交部署者的公网地址；同时手机端需要打包后直接用，不应要求用户在手机上填写服务器地址。

- 手机端：登录页和「我的」不提供控制面地址设置；控制面地址在打包时从配置文件读取。`.env.production` 去掉真实地址，新增 `.env.production.example` 作为模板；本机将真实地址写入不进 Git 的 `.env.production.local`，打包时 Vite 会注入 `VITE_CONTROL_PLANE_URL`。
- 发布脚本 `scripts/publish-wgt.mjs` 的 ECS 主机默认值改为空，需显式 `--host` 或 `WB_ECS_HOST`。
- 测试/文档中的示例 IP 改为文档保留地址或占位符；旧提交历史仍保留原地址，如需彻底从远程历史清除需要另行重写历史。
- 验证：workbench-app `npm run check` 通过（类型检查、27 个测试文件 152 项测试、H5 构建）；桌面端 `npm run check` 通过。未重新打包或发布 App。

## 2026-12-17 执行中长轮次进入会话看不到历史

**问题**：模型在执行长轮次时进入会话页，顶部只显示「下拉加载更多历史」和执行面板，上面已有的历史不显示。

- 原因：DSH 时间线按消息条数（user/assistant）往回截断，而一个长轮次的每个工具步骤都会产生一条空正文 `assistant/message`，最新一页（`maxMessages=30`）可能整页都属于当前轮次、一条用户消息都没有。App 只取这一页再按用户轮次截断，可见消息就只剩空/工具条目，页面只剩执行面板和加载历史提示；后续 follow snapshot 还会用 `snapshot.hasMore` 覆写 `hasMoreHistory`。
- 新增 `src/pages/session/initial-history.ts`：首屏按 `beforeSeq` 继续往前翻页，直到累计够最近 3 个用户轮次（最多 8 页），翻页失败保留已有内容并保持 `hasMore`；注入的上下文用户消息不计入轮次。`index.vue` 的 `load()` 改用该读取，`timelineOldestSeq` 记录补历史用的边界，`loadHistory()` 改为按原始 seq 边界翻页，即使当前页没有可显示条目也能继续往前补。
- `handleFollowSnapshot` 不再用固定 30 条的 `snapshot.hasMore` 覆写首屏历史状态。
- 验证：`npm run check` 通过（`vue-tsc`、27 个测试文件 152 项、H5 构建），新增 `src/pages/session/__tests__/initial-history.test.ts` 8 项。
- 发布：`versionCode` 140，`npm run build:app` 后取 `dist/build/app`（不含 `uni_modules`）、去掉压缩 manifest 的 `plus.distribute` 并排序，压成 `__UNI__99DA4AF__20261217070948__v140.wgt` 上传 ECS；`latest.json` 已更新，旧清单备份为 `latest-1.0.0-20261217071015.json`，公网下载校验通过。未做真机验收。

## 2026-12-16 进行中的目标与 /plan、/goal 命令

**问题**：手机端只能看到会话底部的任务清单（todo 投影），看不到桌面端那条「进行中的目标」；`/plan`、`/goal` 这类斜杠命令在 App 里无处可用——发出去会被当成普通消息交给模型。

- 桌面桥 `dsh-remote-bridge` 新增三个路由，都不改 DSH 的写协议：`GET /sessions/:id/goal`（读 goal 投影，无目标返回 `goal: null`）、`GET /sessions/:id/commands`（`ctx.commands.list` 的命令名/说明/参数提示）、`POST /sessions/:id/commands {line}`（`ctx.commands.execute`，只接受以 `/` 开头的行）。health 的 `services` 增加 `goal`、`commands` 两项。
- 网关 `dsh-remote-gateway` 同步代理这三个路由，手机端只认网关。
- App：`src/components/SessionGoalCard.vue` 在任务卡片上方展示尚未完成的目标（进行中、已暂停、受阻，以及轮次和受阻原因）。`useSessionQueue` 与任务一起轮询目标。收到完成状态后收起卡片，空闲时停止轮询。输入框内容以 `/` 开头且没有附件时走 `executeGatewayCommand`，交给 DSH 的命令解析，失败时把原文还回输入区。草稿会话（还没有 sessionId）会先提示先发一条消息。
- 生效条件：桥和网关改动需要重启 Person Workbench 的 DSH 引擎；App 改动随下一次 WGT 下发。
- 验证：桌面 `npm run check` 494 项通过（新增桥 2 项、网关 1 项路由用例）；App `npm run type-check`、`vitest` 144 项、`build:h5` 通过。真机端到端验证：用控制面 token 直连桥，`/goal` 设置后 `goal.objective`/`phase`/`roundsStarted` 正确回读，`/plan`、`/plan off`、`/goal clear` 均被接受且清除后回到 `null`。未做手机真机验收，网关到手机一段仍是单元测试覆盖。

## 2026-12-16 会话回复中的工作区截图

**问题**：桌面 assistant 回复里的 Markdown 本地截图（如 `![模型页](D:/...png)`）在手机端只显示原始语法。

- 桌面桥 `dsh-remote-bridge`：读取 assistant 正文时识别工作区内的本地图片语法，转换成手机端已有的 `imageRefs`，并从手机文本中移除对应 Markdown；复用既有 `GET /sessions/:id/images/:attachmentId` 返回 base64，不新增网关接口。仅接受会话 `cwd` 内、常见位图扩展名（png/jpg/jpeg/webp/gif）、≤10MB、`realpath` 仍在工作区内的文件；越界、非图片或超限的引用保留原文。
- App：连续 assistant 片段合并（`timeline-items.ts` 的 `toChatItems` / `mergeAdjacentAssistants`）时合并并按 `attachmentId` 去重 `imageRefs`，避免分段回复丢失截图。
- 生效条件：桌面桥改动需要重启 Person Workbench 的 DSH 引擎；App 合并修复随本次 WGT（versionCode 138）下发，旧版 App 对单段回复已可直接显示新桥返回的图片引用。
- 验证：桌面桥 `bridge.test.mjs`、`router.test.mjs` 通过；workbench-app `npm run check` 通过（类型检查、测试、H5 构建）。

## 2026-12-15 多会话时全局提问/授权

**问题**：手机端只在进入某个会话详情页时轮询 `/attentions` 并把桥切到 `bridge`；停在会话首页、切到别的页面或离开会话时立即切回 `passthrough`。多个会话同时跑时，后台会话的提问/授权被交给桌面，而桌面只显示当前打开的会话；该会话不在桌面当前页时，手机端收不到任何提示。

- `src/stores/attentions.ts` + `src/utils/attention-queue.ts`：App 级全局轮询所有待处理项（1.2 秒一次），前台期间持续保持桥 `bridge` 模式（每 15 秒重申一次，覆盖 DSH 重启后模式重置），退后台才 `passthrough` 交还桌面；切换工作台时把旧工作台切回 `passthrough`。当前正在查看的会话优先，其余按创建时间排队；标题按需从会话列表补全，未拿到时显示短会话 id。
- `src/components/GlobalAttentionLayer.vue`：挂在会话首页（Shell）和会话详情页的全局弹层，展示提问/授权卡片、来源会话标题、待处理总数和「查看会话」入口；从首页 `navigateTo`，从另一个会话页 `redirectTo`。原来的 `useSessionAttention` 和「其他会话有 N 项待处理」角标已移除。
- `src/App.vue`：按 App 的 `onShow`/`onHide` 启动/停止全局注意力中心，不再由会话页 onShow/onHide 控制桥模式。
- 验证：workbench-app `npm run check` 通过（type-check、26 个测试文件 143 项测试、H5 构建）。未重新打包/发布 App，未做真机验收；需要更新手机端资源包后验证多会话场景。

## 2026-12-15 手机端显示模型异常

- 桌面桥 `normalizeEvent` 不再把所有 `turn/end` 都当成「本轮结束」：带失败原因（`error`、`interrupted`、退出登录取消）时输出 `kind: 'error'` 条目，带 `code`/`text`/`turn`；`llm/retry` 输出 `kind: 'retry'` 条目（失败码、文案、重试次数）。桥改动需要重启 Person Workbench 的 DSH 引擎后生效。
- App：`timeline-items` 把 `error` 映射为 `role: 'error'`，按桌面端口径将 `QUOTA`/`ACCOUNT_QUOTA`、`AUTH`、`ACCOUNT_SIGNED_OUT`、`INTERRUPTED` 等错误码转成中文文案，未知错误保留原文；重试事件进入执行摘要的「重试 n/max」步骤。`SessionTimeline` 新增「本轮运行失败 / 任务已停止」错误卡，历史时间线与实时 follow 都会显示。
- 验证：workbench-app `npm run check`（type-check、139 项测试、H5 构建）通过；person-workbench `npm run check` 与 `node --check` 通过。未重新打包/发布 App，手机端需要更新资源包或安装包后生效；本轮未做真机验收。

## 2026-12-15 v1.0.0 定版

**App 以 v1.0.0 定版（2026-12-15，用户确认核心功能验收通过：对话、发文件等可见）。** `src/manifest.json` 的 `versionName` 为 `1.0.0`、`versionCode` 为 `137`，`package.json` 同步为 `1.0.0`。本次不重新打包 APK、不发布 WGT，安装包与真机验证留待下次打包；版本以仓库 tag `v1.0.0` 为准。

- 移除配对码添加流程：删除 `WorkbenchPairingSheet.vue` 以及 `confirmPairing`、`confirmPairingByCode` 接口；工作台页不再提供「添加工作台」配对码入口，改为在「账号下的工作台」里点「连接」绑定同一账号下已注册的电脑。旧客户端使用的控制面配对接口保留兼容。
- 绑定失败提示改为「换取设备令牌失败，请重新连接工作台」；会话页「添加工作台」按钮只切换到工作台页。
- 验证：`npm run check` 通过（`vue-tsc` 类型检查、vitest 测试、H5 构建）。未重新打包 APK/WGT，真机尚未验证本次移除配对码后的绑定流程。

## 2026-12-14 跨平台附件导入

**需要重新打包 APK。旧版基座缺少原生插件，不能单独下发本次 WGT。** 当前只验证了构建和模拟调用，未在卓易通和原生鸿蒙设备上验收。

- Android（含卓易通 APK）用系统文档选择器和 Kotlin 后台流复制。原生鸿蒙用文档或照片选择器和系统文件接口。实现位于 `src/uni_modules/wb-attachments`，H5 独立使用浏览器 File。
- 单次最多 9 个，单个 20 MiB。选中后先复制并校验，任一失败就清理本批副本，保留之前已选的附件。图片按原文件发送。旧版草稿附件、系统已回收的缓存需要重选。
- 原生每段读取 384 KiB，App 仍合并成单个 Base64 字段上传。工作台逐个返回 receiptId，再发送消息。移除或消息受理后清理，发送失败保留副本供重试。大文件仍需关注内存和网络超时。
- 真机验收请分别从下载目录、第三方文件提供方和相册选择文件，覆盖中文名、多选、预览、移除、切后台再发送、断网重试及超限拒绝。对比工作台收到的普通文件与原始文件的 SHA-256。

## 2026-12-14 多工作台与实时会话

**本轮已完成源码和 H5 验证，未发布 App，未做本轮真机公网验收。**

- `src/services/bindings.ts` 首次读取旧绑定时，用当前服务器和工作台 ID 生成 `/cp/v1/gateway/{workbenchId}/remote-gateway`，保留设备令牌与当前选择。配对码和免码恢复都只向目标中继兑换授权。已移除刷新列表时改回共享入口的逻辑。
- `src/views/workbenches/` 分开展示心跳、中继、网关状态。心跳正常但中继离线时，先查桌面连接日志和代理。中继在线也可能只剩长轮询。网关可用但工作台不可用时查桌面 DSH 桥。若报身份不匹配，先更新电脑端网关插件并重启 DSH，旧版探活返回的是主机名。
- `src/api/gateway-follow.ts` 保留原生 App 的 5+ XHR 增量读取，H5 使用 fetch 响应流。`src/pages/session/useSessionFollow.ts` 和 `index.vue` 在收到首个业务事件后退出快速轮询，运行中每 5 秒校准状态。断线时运行中每秒、空闲每 2 秒刷新并退避重订阅。切后台取消，回前台重新订阅，丢弃旧连接迟到的事件。
- `npm run check` 通过类型检查、114 项测试及 H5 构建。回归覆盖双工作台迁移、响应身份不符、UTF-8 跨分片、断线和前后台切换。双网关联调使用模拟手机与模拟上游，已验证首段增量及断流恢复。
- 上线先更新控制面、两台桌面和网关，再更新 App。当前 HTTP 配置对应明文 WS，TLS 与代理说明见同级仓库 `workbench-server/docs/websocket-relay.md`。更换服务器地址后需重新登录并恢复绑定。真机待验收同账号双电脑切换、长回答增量、切后台再恢复及断网重连。

## 既有功能

- 蓝白主题：`src/styles/app.scss` 设计令牌统一为主色 `#0b63f0`、背景 `#f5f8ff`、白色 surface；移除墨绿色。
- 单 Shell 架构：`src/pages/shell/index.vue` 常驻会话/项目/工作台/我的四个视图，tab 切换只改可见性和 `active` 状态，不 reLaunch、不重建页面，滚动位置保留。
- 旧 tab 页保留薄重定向，避免历史路由和通知跳转失效。
- 会话页：项目筛选改为横向 chip；会话卡显示真实标题/项目/相对时间/运行中状态；刷新、空态、骨架、工作台切换完整。
- 聊天页：Markdown、代码块、表格、工具调用行；流式输出；滚动靠近底部自动跟随，上滑显示「最新」小圆按钮，回到底部隐藏；发送/停止/提问/选择器齐全。
- 手机端提问：桌面桥处于 `bridge` 模式时，通过网关 `GET /attentions` 拉取待答问题，会话页以底部弹层展示单选/多选/自定义答案卡，提交后回传 `POST /attentions/:id/answer`，并继续轮询等待 Agent 回复。提交答案后会保留 60 秒宽限轮询，避免 Agent 尚未把 `running` 置真时页面提前停表。
- 手机端授权：同一 attention 队列里的 `approval` 以底部弹层展示「授权申请」，支持允许一次/拒绝，回传 `POST /attentions/:id/decide`。
- 模型同步：会话页每 5 秒从 `/sessions` 摘要同步桌面端当前的模型和权限；手机选择模型继续走 `/sessions/:id/model`，两端操作同一个会话模型。
- 历史消息分页：首屏只显示最新 3 条可见消息，会话滚动到顶部继续下拉时按 `beforeSeq` 加载更早一页，历史加载后保持当前位置。
- 消息复制：移除 `longpress` 直接复制；改为按下 650ms 且手指移动不超过 10px 才复制，滚动查看历史不再误弹「已复制」。
- 注入上下文：时间线里「项目记忆（自动注入…）」和「用户长期记忆（dsh-memory-keeper）」不再渲染成用户气泡。
- 登录页：用户名/密码校验和 400/401 统一提示「请输入正确的用户名和密码」；网络失败提示「无法连接服务器，请检查手机网络后重试」；错误条绝对定位，不挤压登录按钮。
- 字体/图标：字号阶梯统一为 `24/28/32/40/56rpx`；tab、刷新、新建、返回、编辑、删除、发送等图标全部重绘为一致线条风格。
- 在线更新下载进度：不再用 `uni.showLoading` 逐百分比刷新（App 端每次调用都会先关闭再重建原生等待框，下载时进度框一直闪），改为 `components/AppUpdateProgress.vue` 覆盖层 + `stores/update-progress.ts` 状态，进度只前进；覆盖层挂在 Shell、登录页、会话详情页。
- 会话流式输出滚动：自动贴底和用户意愿分开——`autoScrollToBottom()` 执行前重新确认 `stickToBottom` 与手指是否按住，`pinToBottom()` 只在发送、点「最新」、首次加载时恢复跟随；流式贴底改为瞬时滚动；手指连续上滑累计到 12px 即脱离跟随并显示「最新」（慢速拖动靠累计，不依赖单次回调幅度），且只认手指（含松手惯性）造成的回退，正文变长变短不会误判。
- 执行过程样式：每轮回复顶部一条折叠摘要（运行中「正在执行请求」+计时，结束「已完成，用时 X」），默认收起；展开后一行一步骤（思考/运行命令/读取/工具调用 + 简短参数），点单条思考再看全文；工具卡不再铺进消息流，底部浮动执行卡去掉，回答正文单独一层。逻辑在 `components/chat/turn-model.ts` + `ChatRunPanel.vue`，旧 `ChatExecutionCard`/`ChatRunSummary`/`ChatReasoning` 已删。
- 问答/授权弹层：卡片高度按实际可视区域量（`selectorQuery` 量 `.cw-question-layer`）后用内联 `max-height` 限制，选项区 `overflow-y:auto` 内部滚动、按钮始终可见；监听自由窗口尺寸和键盘变化重新测量，小窗模式不再把选项裁掉。
- 在线状态：会话页和列表页统一走 `services/connection-status.ts`（并发合并、单次失败重试一次、1.5s 缓存）；离线后 5 秒自动重探，任一状态请求成功立即恢复绿点，单次抖动不再把在线点打成灰。
- 输入框：`auto-height` 在 App 端会把 textarea 内部容器撑到全高、盖住下面的模型/权限行；关掉 auto-height，改按 `@linechange` 的行数自己算高度（最多 6 行），超出部分在输入框内部滚动。
- 错误文案：`errorText()` 统一把 `request:fail abort statusCode:-1 timeout` 这类网络错误换成「网络有点慢，请稍后重试」；prompt 超时从 15 秒放宽到 60 秒（桥最多等 30 秒），回答/授权请求放宽到 30 秒。
- 执行摘要：整轮结束后即使个别工具事件没收到结果，也不再显示转圈（面板按 `run.running` 决定是否转圈）。
- 补历史：改为量锚点消息前后的视口位置，用 `scroll-top` 补偿，不再用 `scroll-into-view` 跳回（会先跳到最旧再跳回来，闪一下）。
- 桌面桥：`normalizeEvent` 只把 `source.kind === 'user'` 的 user/message 当作用户消息；项目记忆、时间上下文、技能目录、后台任务结果等注入内容不再变成手机上的用户气泡，也不会把执行过程切到错误的一轮。桌面端需要重启一次 DSH 才生效。
- 会话列表：桥为每个会话补 `lastReplyAt`（最后一次 `turn/end`，回退 `assistant/message`，带缓存、单次最多补算 40 个）；App 按它排序，运行中置顶显示「进行中」，其它显示「X 分钟前」。
- 补历史：`hasMoreHistory` 只按用户轮次判断（`hasEarlier`），工具/思考/提示条不再被当成「还有历史」；进入会话定位完成后 400ms 内不响应 `scrolltoupper`，不会一进去就自动补一页。
- 服务器链路：`api/http.ts` 请求加 12 秒超时、GET/可重试错误自动重试一次（鉴权接口不重试）；手动检查更新失败 800ms 后重试一次；网关轮询 `state` 用 8 秒、`timeline` 用 12 秒超时，避免中继挂起请求长时间占用连接。
- 草稿：输入框按 `sessionId` 缓存文本和附件元数据（300ms 防抖、7 天过期、发送后清空），退出再进会话能恢复。
- 版本 0.1.6（106）：打包走 HBuilderX 云端证书（包名 `com.workbench.remote`）；发布目录在 ECS 的 `/www/workbench/releases/__UNI__99DA4AF/android/`，上传 APK 后覆盖 `latest.json`（旧清单留 `latest-<版本>.json`）。

## 运行

```bash
npm install
npm run dev:h5 -- --host 127.0.0.1 --port 5173
```

登录接口走控制面，地址在登录页「控制面地址」配置（打包时可由 `VITE_CONTROL_PLANE_URL` 提供默认值）；控制面不可达时无法登录。登录后拉会话/工作台数据还需要桌面端 `Person Workbench` 运行，并在 `设置 → 手机远程` 保持本地网关在线（默认 `127.0.0.1:8791`）。

## 早期版本验证（不代表本轮真机结果）

- `npm run check`：type-check 通过，21/21 测试通过，H5 构建通过。
- `npm run build:app`：通过，已部署到 MuMu/HBuilder 标准基座验证。
- 网关 `node --test`：22/22 通过，覆盖 `/attentions`、`/attentions/:id/answer`、`/attentions/:id/decide` 和 `/mode` 代理。
- 真机检查：四个 tab 页面、会话列表、项目筛选、工作台卡、个人页、聊天发送/回复、上滑出现「最新」和回到底部均正常；tab 切换前后滚动位置一致。
- 真机提问链路：桌面桥切到 `bridge` 模式后，AskUserQuestion 在手机端弹出问题卡；选择 A 后提交，桥收到答案并继续生成下一轮回复。
- 真机/网关分页验证：`timeline?maxMessages=30` 与 `timeline?maxMessages=30&beforeSeq=<firstSeq>` 返回前向历史，首屏逻辑只显示最新 3 条；MuMu 打开会话无 `URLSearchParams` 报错，向上滚动能补历史。
- 授权申请卡已接入同一 attention 弹层，网关 `/attentions/:id/decide` 路由测试通过；真实 approval/request 事件由桌面工具触发。
- 注入过滤：会话时间线中的「项目记忆（自动注入…）」不再出现在聊天气泡。
- 模型同步：会话页状态轮询会低频读取 `/sessions` 摘要，覆盖桌面端改动的模型/权限；手机选择的模型由 `/sessions/:id/model` 写回同一会话。
- 登录错误态：390×844 下登录按钮 y 坐标出现错误前后都是 489px，位移 0。

## 注意

- 桌面端未启动时仍可登录并查看账号下的工作台，访问会话需要目标电脑的中继、网关和 DSH 桥均可用。
- 当前 App 资源由 `npm run build:app` 生成后推送到 HBuilder 基座；换原生插件或改 `manifest.json` 原生配置时需要自定义基座/云打包。
