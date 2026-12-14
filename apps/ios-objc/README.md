# FlowForge iOS 原生客户端（Objective-C / UIKit）

纯 Objective-C + UIKit 原生 iOS App，不依赖 WebView / 网页前端，直接调用现有 NestJS 后端 API。

> 交付形态：**原生 iPhone / iPad App**（纯 OC，无 Web 页面）。后端保留已通过端到端测试的 NestJS 服务，可通过 Docker 部署到云端；GitHub Actions 负责在 macOS 云端 runner 上编译打包。

---

## 功能清单

- **登录与账号**
  - 开发模式：输入任意邮箱 + 昵称（`x-dev-user-id` 请求头，对应后端 `AUTH_MODE=dev`）
  - Supabase 模式：后端返回 `authMode=supabase` 时自动显示密码登录与注册，App 直接调用 Supabase Auth REST API 获取 JWT
  - 登录页可随时修改「服务器地址」：`http://localhost:3000/api`（模拟器）、电脑局域网 IP（真机同 Wi-Fi）、或云端 HTTPS 地址
  - 「我的」页面：显示账号、认证模式、服务器地址，可修改显示名称、退出登录
- **工作流列表**
  - 列表展示节点数 / 连线数 / 更新时间，支持下拉刷新、左滑删除、新建工作流
- **节点画布编辑器**
  - 原生 `UIScrollView + FFCanvasView` 画布：双指缩放、拖动画布、拖动节点
  - 节点卡片：按分类着色、显示输入/输出端口、运行状态（运行中/成功/失败/跳过/已取消）
  - 添加节点：工具栏「节点库」弹出节点列表（自动刷新自定义节点），点击即添加
  - **点击式连线**（触屏友好）：先点上游节点右侧输出圆点，再点下游节点左侧输入圆点；自动校验自身连接、端口类型兼容、循环依赖；重复连接同一输入端口会替换旧连线
  - 节点属性面板：显示名称、字符串/多行文本/数字/枚举/布尔参数编辑、端口信息、删除节点
  - 工作流设置：无选中节点时编辑标题与描述
  - 工具栏：节点库 / 示例 / 保存 / 校验 / 运行 / AI 编排 / 发布为应用
  - 载入示例：一键生成 `文本输入 → LLM 对话 → 输出展示`
- **运行与结果**
  - 保存 → 校验 → 运行；通过 SSE 实时接收事件，节点状态实时更新
  - 运行面板：状态、取消运行、文本结果、图片结果（异步加载/点击预览）、视频结果（AVPlayer 播放）、事件日志
- **AI Agent 编排**
  - 原生对话界面：发送需求 → 后端调用 OpenRouter 生成/修复工作流 JSON → 展示回复、节点数与校验结果 → 「应用到画布」
  - 附带 3 个示例需求快捷按钮
- **发布应用 / 应用市场 / 应用运行**
  - 画布内「发布为应用」表单：标题、描述、分类、slug → 创建并上架
  - 「市场」Tab：搜索、分类筛选（全部/文本/图像/视频/综合/其他）、下拉刷新
  - 应用运行页：根据 `inputSchema.fields` 自动生成表单，运行并通过 SSE 显示状态与文本/图片/视频结果，展示我的运行记录，支持「Remix 到我的工作流」
- **自定义节点包**
  - 「节点」Tab：节点包列表（草稿/已发布/已停用），点击包可发布/停用/删除
  - 新建节点包：名称/版本/描述 + JSON 清单编辑（预置可用的 HTTP Echo 示例），创建后发布即可在画布节点库中使用
- **深色原生 UI**，支持 iPhone 与 iPad（`TARGETED_DEVICE_FAMILY = 1,2`）、竖屏/横屏

---

## 目录结构

```
apps/ios-objc/
├─ project.yml                     # XcodeGen 工程描述（GitHub Actions / 本地生成 .xcodeproj）
├─ README.md
└─ FlowForge/
   ├─ main.m / AppDelegate / SceneDelegate / Info.plist
   ├─ Assets.xcassets/AppIcon.appiconset   # 1024×1024 应用图标
   ├─ Core/
   │  ├─ FFSession                   # 会话与配置持久化（NSUserDefaults）
   │  ├─ FFAPIClient                 # REST API 封装（NSURLSession）
   │  ├─ FFSSEConnection             # SSE 流式事件解析
   │  ├─ FFResultView                # 结果渲染（文本/图片/视频）
   │  └─ FFUtils                     # 工具函数、主题、颜色
   └─ UI/
      ├─ LoginViewController          # 登录（dev / supabase）
      ├─ FFTabBarController           # 底部 Tab：工作流 / 市场 / 节点
      ├─ WorkflowsViewController      # 工作流列表
      ├─ EditorViewController         # 画布编辑器（工具栏/属性面板/运行面板/SSE）
      ├─ FFCanvasView / FFNodeCardView# 原生节点画布与节点卡片
      ├─ NodeLibraryViewController    # 节点库弹窗
      ├─ AgentViewController          # AI 编排对话
      ├─ PublishViewController        # 发布为应用
      ├─ MarketViewController         # 应用市场
      ├─ AppRunViewController         # 应用运行页
      ├─ CustomNodesViewController    # 自定义节点包列表/操作
      ├─ NodePackageFormViewController# 新建自定义节点包
      └─ ProfileViewController        # 我的 / 退出登录
```

---

## 构建与安装（不需要本地电脑的开发方式）

### 方式 A：GitHub Actions 自动编译（推荐）

把 `workflow-platform` 目录作为 GitHub 仓库根目录推送后，Actions 工作流 `.github/workflows/ios.yml` 会自动在 GitHub 的 macOS runner 上：

1. 安装 XcodeGen 并生成 `FlowForge.xcodeproj`
2. 编译 iOS Simulator 版本（验证源码可编译）
3. 归档 `iphoneos` 版本并打包 **未签名 IPA**，作为 Artifact `FlowForge-unsigned-ipa` 上传（保留 30 天）

**未签名 IPA 不能在 iPhone 上直接安装**，需要签名：

- 如果你有 **付费 Apple Developer 账号（$99/年）**：
  1. 在 App Store Connect 创建 App，Bundle ID 使用 `com.flowforge.app`（或在 `project.yml` 中改成你自己的唯一 Bundle ID）；
  2. 在 App Store Connect → 用户和访问 → 集成 → App Store Connect API 密钥，创建一个 **App 经理或管理员** 权限的密钥，下载 `.p8` 文件，记下 Key ID 与 Issuer ID；
  3. 在 GitHub 仓库 Settings → Secrets and variables → Actions 添加：

     | Secret 名称 | 内容 |
     |---|---|
     | `APPLE_TEAM_ID` | Apple Developer 团队 ID（10 位字符） |
     | `APP_STORE_CONNECT_API_KEY_ID` | API Key 的 Key ID |
     | `APP_STORE_CONNECT_API_ISSUER_ID` | API Key 的 Issuer ID |
     | `APP_STORE_CONNECT_API_KEY_CONTENT` | `.p8` 文件完整文本内容 |

  4. 在 GitHub Actions 页面手动运行 `iOS Build (Objective-C)`，勾选 `upload_testflight = true`；
  5. 构建完成后，在 iPhone 的 **TestFlight** App 中安装测试（全程不需要本地电脑）。
  6. 想长期分发/上架时，在 App Store Connect 提交审核即可。

- 如果只有 **免费 Apple ID**：
  - GitHub Actions 无法替你完成免费签名，需要 AltStore / Sideloadly 等工具借助电脑自签安装未签名 IPA（7 天有效），或使用第三方签名服务（稳定性无保证）。
  - 也可以在有 Mac 的电脑上打开 Xcode 选择个人 Team 直接运行到真机。

### 方式 B：在 Mac 上本地构建

环境要求：macOS + Xcode 15+ + XcodeGen（`brew install xcodegen`）。

```bash
cd apps/ios-objc
xcodegen generate
open FlowForge.xcodeproj        # 在 Xcode 中选模拟器或真机运行
# 或命令行构建模拟器版本：
xcodebuild -project FlowForge.xcodeproj -scheme FlowForge -sdk iphonesimulator \
  -destination 'platform=iOS Simulator,name=iPhone 15' CODE_SIGNING_ALLOWED=NO build
```

> 本项目的源码在无 Xcode 的环境中生成，尚未在本机实际编译；首次推送到 GitHub 后，Actions 会完成编译验证。如遇编译错误，请查看 Actions 日志中具体的文件行号并修正。

---

## 后端部署（保留 NestJS，无需本地电脑）

App 只是客户端，仍然需要一个运行中的 NestJS 后端。仓库已提供：

- 根目录 `Dockerfile`（构建并运行 `apps/api`）
- `.github/workflows/backend.yml`（推送到 `main` 时自动构建 Docker 镜像并推送到 GHCR：`ghcr.io/<owner>/flowforge-api:latest`）

推荐部署方式（任选其一，均支持从 GitHub 自动部署）：

1. **Railway / Render / Fly.io**：新建 Web Service → 选择 GitHub 仓库 → 使用 Dockerfile 构建；配置环境变量与端口 `3000`。
2. **任意云服务器**：`docker pull ghcr.io/<owner>/flowforge-api:latest` 后 `docker run -d -p 3000:3000 --env-file .env ghcr.io/<owner>/flowforge-api:latest`。
3. 在 GitHub 仓库配置 Secret `DEPLOY_HOOK_URL`（Railway/Render 的部署钩子），`backend.yml` 构建推送后会自动触发重新部署。

### 后端环境变量

```dotenv
PORT=3000
# 本地演示可用 dev + memory；正式使用请用 Supabase 持久化（先执行 supabase/migrations/0001_init.sql）
AUTH_MODE=dev
STORE=memory
# 或者：
# AUTH_MODE=supabase
# STORE=supabase
# SUPABASE_URL=https://xxx.supabase.co
# SUPABASE_ANON_KEY=...
# SUPABASE_SERVICE_ROLE_KEY=...

# 文本 / 图片 / Agent 使用 OpenRouter
OPENROUTER_API_KEY=你的密钥
OPENROUTER_DEFAULT_MODEL=openai/gpt-4o-mini
OPENROUTER_IMAGE_MODEL=google/gemini-2.5-flash-image-preview

# 视频生成服务（可选，异步 submit/status 协议）
VIDEO_PROVIDER_BASE_URL=
VIDEO_PROVIDER_API_KEY=

# 自定义 HTTP 节点：生产环境设为 false（仅 https 且拦截内网地址）
ALLOW_PRIVATE_NODE_URLS=false
```

### App 连接后端

- **iOS 模拟器**：登录页服务器地址填 `http://localhost:3000/api`（默认值）。
- **真机**：填电脑局域网地址（如 `http://192.168.1.10:3000/api`，需与手机同一 Wi-Fi），或填云端 HTTPS 地址（如 `https://your-api.up.railway.app/api`）。
- 若后端 `AUTH_MODE=supabase`：App 登录页会自动切换为 Supabase 邮箱密码模式，此时需要填写 Supabase URL 与 Anon Key（也可直接改 `Info.plist` 中的 `SUPABASE_URL` / `SUPABASE_ANON_KEY` 默认值），登录后可正常访问受保护接口。

---

## App 使用说明（对应产品五层）

1. **登录**：输入服务器地址、任意邮箱与昵称进入工作台（dev 模式）。
2. **工作流 Tab**：点击右上角 `+` 新建 → 进入画布；点击列表项编辑，左滑删除。
3. **画布**
   - 「示例」一键生成示例工作流；
   - 「节点库」选择节点添加（图片生成 `AI 图片生成`、视频生成 `AI 视频生成`、文本/拼接/输出等）；
   - 拖动节点移动位置；双指缩放画布；
   - 点击上游输出圆点 → 点击下游输入圆点完成连线；空白处点击取消连线/取消选中；
   - 底部「属性」面板改节点参数（提示词、模型、系统提示词、宽高比等）或无选中节点时改工作流标题/描述。
4. **校验 / 运行**：工具栏「校验」检查图合法性；「▶ 运行」后底部自动切到「运行」面板，节点卡片实时显示状态，完成后展示文本/图片/视频结果。
5. **✨ AI 编排**：输入自然语言需求或点示例 → 等待 Agent 生成 → 预览校验结果 → 「应用到画布」。
6. **发布为应用**：工具栏「发布为应用」→ 填标题/描述/分类 → 发布成功。
7. **市场 Tab**：搜索/筛选应用 → 点进应用运行页 → 填表单运行 → 看结果与运行记录 → 可 Remix 到自己的工作流。
8. **节点 Tab**：管理自定义 HTTP 节点包（创建 → 发布 → 在画布节点库中使用；可停用/删除）。
9. **我的**：在工作流 Tab 左上角「我的」进入，可改昵称或退出登录。
