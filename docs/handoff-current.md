# Workbench App 当前交接

## 本轮完成

- 蓝白主题：`src/styles/app.scss` 设计令牌统一为主色 `#0b63f0`、背景 `#f5f8ff`、白色 surface；移除墨绿色。
- 单 Shell 架构：`src/pages/shell/index.vue` 常驻会话/项目/工作台/我的四个视图，tab 切换只改可见性和 `active` 状态，不 reLaunch、不重建页面，滚动位置保留。
- 旧 tab 页保留薄重定向，避免历史路由和通知跳转失效。
- 会话页：项目筛选改为横向 chip；会话卡显示真实标题/项目/相对时间/运行中状态；刷新、空态、骨架、工作台切换完整。
- 聊天页：Markdown、代码块、表格、工具调用行；流式输出；滚动靠近底部自动跟随，上滑显示「最新」小圆按钮，回到底部隐藏；发送/停止/提问/选择器齐全。
- 手机端提问：桌面桥处于 `bridge` 模式时，通过网关 `GET /attentions` 拉取待答问题，会话页以底部弹层展示单选/多选/自定义答案卡，提交后回传 `POST /attentions/:id/answer`，并继续轮询等待 Agent 回复。提交答案后会保留 60 秒宽限轮询，避免 Agent 尚未把 `running` 置真时页面提前停表。
- 手机端授权：同一 attention 队列里的 `approval` 以底部弹层展示「授权申请」，支持允许一次/拒绝，回传 `POST /attentions/:id/decide`。
- 模型同步：会话页每 5 秒从 `/sessions` 摘要同步桌面端当前的模型和权限；手机选择模型继续走 `/sessions/:id/model`，两端操作同一个会话模型。
- 配对回退：桌面端未设置公网网关时，配对换设备令牌会在局域网地址失败后尝试 `http://<控制面主机>:8792/remote-gateway`，避免桌面显示在线但手机添加提示不在线。
- 历史消息分页：首屏只显示最新 3 条可见消息，会话滚动到顶部继续下拉时按 `beforeSeq` 加载更早一页，历史加载后保持当前位置。
- 消息复制：移除 `longpress` 直接复制；改为按下 650ms 且手指移动不超过 10px 才复制，滚动查看历史不再误弹「已复制」。
- 注入上下文：时间线里「项目记忆（自动注入…）」和「用户长期记忆（dsh-memory-keeper）」不再渲染成用户气泡。
- 登录页：用户名/密码校验和 400/401 统一提示「请输入正确的用户名和密码」；网络失败提示「无法连接服务器，请检查手机网络后重试」；错误条绝对定位，不挤压登录按钮。
- 字体/图标：字号阶梯统一为 `24/28/32/40/56rpx`；tab、刷新、新建、返回、编辑、删除、发送等图标全部重绘为一致线条风格。
- 在线更新下载进度：不再用 `uni.showLoading` 逐百分比刷新（App 端每次调用都会先关闭再重建原生等待框，下载时进度框一直闪），改为 `components/AppUpdateProgress.vue` 覆盖层 + `stores/update-progress.ts` 状态，进度只前进；覆盖层挂在 Shell、登录页、会话详情页。
- 会话流式输出滚动：自动贴底和用户意愿分开——`autoScrollToBottom()` 执行前重新确认 `stickToBottom` 与手指是否按住，`pinToBottom()` 只在发送、点「最新」、首次加载时恢复跟随；流式贴底改为瞬时滚动；手指连续上滑累计到 12px 即脱离跟随并显示「最新」（慢速拖动靠累计，不依赖单次回调幅度），且只认手指（含松手惯性）造成的回退，正文变长变短不会误判。
- 执行过程样式：每轮回复顶部一条折叠摘要（运行中「正在执行请求」+计时，结束「已完成，用时 X」），默认收起；展开后一行一步骤（思考/运行命令/读取/工具调用 + 简短参数），点单条思考再看全文；工具卡不再铺进消息流，底部浮动执行卡去掉，回答正文单独一层。逻辑在 `components/chat/turn-model.ts` + `ChatRunPanel.vue`，旧 `ChatExecutionCard`/`ChatRunSummary`/`ChatReasoning` 已删。
- 问答/授权弹层：卡片高度按实际可视区域量（`selectorQuery` 量 `.cw-question-layer`）后用内联 `max-height` 限制，选项区 `overflow-y:auto` 内部滚动、按钮始终可见；监听自由窗口尺寸和键盘变化重新测量，小窗模式不再把选项裁掉。
- 选文件：鸿蒙卓易通等 Android 兼容层没有暴露 `ContentResolver.query`，改为先 `plus.android.invoke` 再普通调用，都失败时用 URI 末段兜底文件名、读取阶段走流拷贝；内部 TypeError 不再原样弹给用户。
- 在线状态：会话页和列表页统一走 `services/connection-status.ts`（并发合并、单次失败重试一次、1.5s 缓存）；离线后 5 秒自动重探，任一状态请求成功立即恢复绿点，单次抖动不再把在线点打成灰。
- 连接：中继地址（`/cp/v1/gateway/`）下不再建立 SSE —— 中继是请求/响应长轮询，follow 会被整包缓冲、25 秒后才以错误结束并占住一条桌面端通道；改为轮询（运行中 1 秒、空闲 2 秒）。
- 输入框：`auto-height` 在 App 端会把 textarea 内部容器撑到全高、盖住下面的模型/权限行；关掉 auto-height，改按 `@linechange` 的行数自己算高度（最多 6 行），超出部分在输入框内部滚动。
- 附件：一次可选/发送多个文件（SAF `EXTRA_ALLOW_MULTIPLE` + ClipData，H5 `chooseFile` count 9），最多 9 个；每个文件单独上传换 receipt，prompt 的 content 里带多条 file part（桥本来就支持多个 receipt）。
- 错误文案：`errorText()` 统一把 `request:fail abort statusCode:-1 timeout` 这类网络错误换成「网络有点慢，请稍后重试」；prompt 超时从 15 秒放宽到 60 秒（桥最多等 30 秒），回答/授权请求放宽到 30 秒。
- 执行摘要：整轮结束后即使个别工具事件没收到结果，也不再显示转圈（面板按 `run.running` 决定是否转圈）。
- 补历史：改为量锚点消息前后的视口位置，用 `scroll-top` 补偿，不再用 `scroll-into-view` 跳回（会先跳到最旧再跳回来，闪一下）。
- 桌面桥：`normalizeEvent` 只把 `source.kind === 'user'` 的 user/message 当作用户消息；项目记忆、时间上下文、技能目录、后台任务结果等注入内容不再变成手机上的用户气泡，也不会把执行过程切到错误的一轮。桌面端需要重启一次 DSH 才生效。
- 附件读取：`plus.android` 桥拿到的 `InputStream`/cursor 不保证暴露 `close()`，统一走 `closeQuietly`（直接调不到就 `plus.android.invoke`），单/多选发送都不再抛 `i.close is not a function`；`content://` 里编码的 `raw:`/`primary:` 路径会先还原成真实路径再读，`msf:` 这类文档 id 不硬拼路径；多选结果改走 `ClipData` 的 invoke 兜底（部分兼容层直接拿不到）。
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

登录接口走控制面，默认 `http://101.201.113.76:8790`；控制面不可达时无法登录。登录后拉会话/工作台数据还需要桌面端 `Person Workbench` 运行，并在 `设置 → 手机远程` 保持本地网关在线（默认 `127.0.0.1:8791`）。

## 验证

- `npm run check`：type-check 通过，21/21 测试通过，H5 构建通过。
- `npm run build:app`：通过，已部署到 MuMu/HBuilder 标准基座验证。
- 网关 `node --test`：22/22 通过，覆盖 `/attentions`、`/attentions/:id/answer`、`/attentions/:id/decide` 和 `/mode` 代理。
- 真机检查：四个 tab 页面、会话列表、项目筛选、工作台卡、个人页、聊天发送/回复、上滑出现「最新」和回到底部均正常；tab 切换前后滚动位置一致。
- 真机提问链路：桌面桥切到 `bridge` 模式后，AskUserQuestion 在手机端弹出问题卡；选择 A 后提交，桥收到答案并继续生成下一轮回复。
- 真机/网关分页验证：`timeline?maxMessages=30` 与 `timeline?maxMessages=30&beforeSeq=<firstSeq>` 返回前向历史，首屏逻辑只显示最新 3 条；MuMu 打开会话无 `URLSearchParams` 报错，向上滚动能补历史。
- 授权申请卡已接入同一 attention 弹层，网关 `/attentions/:id/decide` 路由测试通过；真实 approval/request 事件由桌面工具触发。
- 注入过滤：会话时间线中的「项目记忆（自动注入…）」不再出现在聊天气泡。
- 模型同步：会话页状态轮询会低频读取 `/sessions` 摘要，覆盖桌面端改动的模型/权限；手机选择的模型由 `/sessions/:id/model` 写回同一会话。
- 配对回退：`exchangeDeviceToken` 在局域网网关不可达时会尝试控制面同主机的 8792 公网网关，并保存实际可用的地址。
- 登录错误态：390×844 下登录按钮 y 坐标出现错误前后都是 489px，位移 0。

## 注意

- App 真机调试依赖桌面端本地网关；桌面端未启动时，App 只能完成登录，无法加载会话/工作台数据。
- 公网走控制面中继：所有网关请求由桌面端主动长轮询取件、整包回传，没有流式通道；因此公网下没有 token 级流式输出，SSE 会在中继上占住一条通道直到超时（已在 App 侧对中继地址禁用 follow）。中继一次只搬运有限并发，高峰时提交/状态请求要排队几秒，这是当前中继设计的限制，不是 App 本地卡顿。
- 当前 App 资源由 `npm run build:app` 生成后推送到 HBuilder 基座；换原生插件或改 `manifest.json` 原生配置时需要自定义基座/云打包。
