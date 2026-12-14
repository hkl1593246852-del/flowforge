# FlowForge — AI 工作流节点平台（M0–M4 全流程）

基于 **NestJS + Supabase + OpenRouter** 的 AI 工作流节点平台。当前已完整实现技术方案五层需求的代码闭环：

- **第一层（M0）**：用户注册登录（Supabase Auth / 开发模式本地身份）+ 用户资料
- **第二层（M1）**：类 ComfyUI 节点画布（React Flow）+ 节点定义协议 + 图校验器 + DAG 执行引擎 + SSE 实时进度
- **第三层（M2）**：AI 图片生成节点、AI 视频生成节点（异步 submit/poll）、声明式 HTTP 自定义节点包管理
- **第四层（M3）**：AI Agent 节点编排（自然语言 → 工作流 JSON → 服务端校验与自动修复 → 一键应用到画布）
- **第五层（M4）**：工作流发布为应用（自动表单映射）、应用市场、应用运行页、Remix 到我的工作流

> 完整技术方案见仓库上一级目录的 `工作流节点平台技术方案.md`。

> 说明：交付形态是 **Web 应用**（电脑/平板/手机浏览器均可访问，已做移动端响应式布局），不是原生手机 App；后续如需手机端，可直接用 PWA 或 WebView/Capacitor 封装。

---

## 目录结构

```
workflow-platform/
├─ packages/
│  ├─ shared/             # 共享类型：Graph / NodeDefinition / RunEvent / App / AgentSession 等
│  └─ graph-validator/    # 图校验 + 拓扑排序（前后端共用，含 node:test 单测）
├─ apps/
│  ├─ api/                # NestJS 后端
│  │  └─ src/
│  │     ├─ auth/         # 双模式认证守卫、/me
│  │     ├─ nodes/        # 节点定义、内置节点执行器、节点注册中心
│  │     ├─ node-packages/# 自定义节点包（声明式 HTTP 节点）
│  │     ├─ providers/    # OpenRouter（LLM + 图片）、视频 Provider、SSRF 防护
│  │     ├─ execution/    # DAG 调度器、事件总线
│  │     ├─ workflows/    # 工作流 CRUD / 校验 / 运行 / SSE
│  │     ├─ agent/        # AI Agent 编排（会话、生成、校验修复循环）
│  │     ├─ apps/         # 应用发布、市场、运行、Remix
│  │     └─ store/        # 存储抽象：MemoryStore / SupabaseStore
│  └─ web/                # React 19 + Vite + @xyflow/react + Zustand 前端
│     └─ src/
│        ├─ features/canvas/ # 节点画布、属性面板、运行面板、Agent 面板、发布弹窗
│        └─ pages/           # 登录、工作流列表、应用市场、自定义节点、应用运行页
├─ supabase/
│  └─ migrations/0001_init.sql   # 完整表结构 + 触发器 + RLS
├─ scripts/
│  ├─ mock-openrouter.mjs # 本地 Mock：OpenRouter / 图片 / 视频 / 自定义 HTTP / Agent
│  └─ e2e.mjs             # 覆盖 M1–M4 的 API 端到端测试
└─ pnpm-workspace.yaml
```

## 环境要求

- **Node.js ≥ 22.12**（开发与测试环境为 Node 24；API 编译为 CommonJS 并加载 workspace 内的 ESM 包，依赖 Node 原生 `require(esm)` 支持）
- **pnpm**（`packageManager` 锁定 pnpm 11.x）
- 可选：Docker + Supabase CLI（本地 Supabase）或 Supabase Cloud 项目

## 快速开始（开发模式，无需 Supabase / Redis）

```bash
cd workflow-platform
pnpm install
pnpm build          # 依次构建 shared / graph-validator / api / web

# 终端 1：启动 API（http://localhost:3000/api）
pnpm --filter @wf/api dev

# 终端 2：启动前端（http://localhost:5173）
pnpm --filter @wf/web dev
```

打开 `http://localhost:5173`，输入任意邮箱与昵称即可进入工作台。开发模式使用本地身份 + 内存存储（重启清空）。

### 1）节点画布与内置节点（M1）

1. 新建工作流 → 工具栏「载入示例」生成 `文本输入 → LLM 对话 → 输出展示` 示例；
2. 左侧节点库点击/拖拽添加节点，右侧属性面板编辑参数；
3. 从上游输出圆点拖到下游输入圆点连线（类型不兼容/端口占用/成环会被阻止）；
4. 「校验」检查图，`▶ 运行` 实时查看节点状态与结果。

内置节点：`input.text` 文本输入、`input.image` 图片输入、`llm.chat` LLM 对话、`image.generate` AI 图片生成、`video.generate` AI 视频生成、`transform.concat` 文本拼接、`output.show` 输出展示。

### 2）图片 / 视频生成（M2）

编辑 `apps/api/.env`（可先 `cp apps/api/.env.example apps/api/.env`）：

```dotenv
OPENROUTER_API_KEY=你的密钥
OPENROUTER_DEFAULT_MODEL=openai/gpt-4o-mini
# OpenRouter 上支持图片输出的模型，按控制台实际可用模型填写
OPENROUTER_IMAGE_MODEL=google/gemini-2.5-flash-image-preview

# 异步视频生成服务（可选；不配置时 video.generate 运行会提示 VIDEO_PROVIDER_NOT_CONFIGURED）
# 协议：POST {base}/submit -> {taskId}；GET {base}/status/:taskId -> {status: queued|running|succeeded|failed, progress?, videoUrl?}
VIDEO_PROVIDER_BASE_URL=
VIDEO_PROVIDER_API_KEY=
```

- 图片节点：输入提示词（可接参考图）→ 输出图片 URL/data URL，结果面板直接渲染；
- 视频节点：自动提交任务并按秒轮询，节点进度条实时更新，输出视频 URL，结果面板内嵌 `<video>` 播放；
- 不配置 OpenRouter Key 时，LLM/图片节点会返回明确错误，其余节点仍可运行。

### 3）自定义节点（M2）

进入顶部导航「自定义节点」页：

1. 填写名称/版本/描述与节点清单 JSON（已预置示例），点击「创建节点包」；
2. 在「我的节点包」中点击「发布」，节点立即出现在画布左侧「节点库」中（刷新工作流编辑器页面即可看到）；
3. 清单格式：

```json
{
  "name": "my-tools",
  "version": "1.0.0",
  "description": "示例自定义节点包",
  "nodes": [
    {
      "id": "echo",
      "title": "HTTP Echo",
      "category": "transform",
      "inputs": [{ "name": "text", "type": "text", "title": "输入文本", "required": true }],
      "outputs": [{ "name": "text", "type": "text", "title": "返回文本" }],
      "params": [],
      "runtime": {
        "type": "http",
        "url": "https://httpbin.org/anything",
        "method": "POST",
        "headers": { "Content-Type": "application/json" },
        "bodyTemplate": { "text": "{{inputs.text}}" },
        "responseMap": { "text": "json.text" },
        "timeoutMs": 30000
      }
    }
  ]
}
```

- 模板变量：`{{inputs.端口名}}`、`{{params.参数名}}`（支持整个字符串占位保留原始类型，或字符串内插值）；
- `responseMap` 使用点路径从响应 JSON 提取输出端口；不配置时按输出端口名从响应对象取字段；
- 生成的节点定义 ID 为 `custom:{包名}:{节点id}`，工作流图与校验会引用该 ID；
- 安全：默认仅允许 https 并拒绝内网/回环地址（DNS 解析后校验，禁止重定向）；本地联调可在 `apps/api/.env` 设置 `ALLOW_PRIVATE_NODE_URLS=true`，生产环境设置 `NODE_ENV=production` 或 `ALLOW_PRIVATE_NODE_URLS=false`。

### 4）AI Agent 编排（M3）

在画布编辑器工具栏点击「✨ AI 编排」打开右侧面板：

1. 输入自然语言需求（或点击示例），例如「做一个文案助手：用户输入主题，LLM 生成宣传文案并展示结果」；
2. 服务端把节点目录（含自定义节点）摘要交给 OpenRouter，要求返回 `{reply, graph}` JSON；解析后用图校验器验证，最多 3 轮自动修复（非法 JSON / 校验错误回传模型重试）；
3. 面板展示回复、节点数、连线数与校验结果，点击「应用到画布」即可替换当前画布内容（标记未保存），随后可微调、保存、运行；
4. 会话消息与最后生成的计划保存在 `agent_sessions` 表中；支持基于当前画布图做增量修改指令。

### 5）发布应用、应用市场与运行页（M4）

1. 在画布编辑器完成并保存工作流，点击「发布为应用」；
2. 填写应用标题、描述、分类、可选 slug → 「发布应用」；服务端会保存 `workflow_versions` 快照并自动从 `input.*` 节点生成表单 schema（字段 key = 节点 id，label 取节点名称/定义标题）；
3. 顶部导航「应用市场」可搜索/按分类筛选已发布应用；
4. 打开 `/apps/:slug` 应用运行页：普通用户只看到表单和结果区，填写表单点击「▶ 运行应用」，SSE 实时推送进度并展示文本/图片/视频结果，可查看「我的运行记录」；
5. 点击「Remix 到我的工作流」可把应用对应的工作流图复制到自己的空间二次编辑；
6. 目前应用运行需要登录（符合方案默认决策）。

## 切换到 Supabase（正式认证 + 持久化）

1. 在 Supabase 控制台创建项目（或本地 `supabase start`）。
2. 执行迁移：`supabase db push` 或在 SQL Editor 中运行 `supabase/migrations/0001_init.sql`。
3. 在 Supabase Auth 中启用 Email 登录（如需注册后立即登录可关闭邮箱验证，或完成邮箱验证流程）。
4. 配置 API 环境变量（`apps/api/.env`）：

```dotenv
AUTH_MODE=supabase
STORE=supabase
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
OPENROUTER_API_KEY=...
```

5. 配置前端环境变量（`cp apps/web/.env.example apps/web/.env.local`）：

```dotenv
VITE_AUTH_MODE=supabase
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_API_BASE_URL=http://localhost:3000/api
```

切换后：前端用 Supabase Auth 注册/登录，JWT 传给 NestJS；NestJS 校验令牌并通过 service_role 访问 Postgres（RLS 作为第二道防线）。所有模块（工作流、运行记录、自定义节点包、应用、Agent 会话）均同时实现了 MemoryStore 与 SupabaseStore。

## 端到端测试（API，覆盖 M1–M4）

使用内置 Mock 服务（同时模拟 OpenRouter 文本/图片/Agent、异步视频服务、自定义 HTTP 目标）。

```bash
# 终端 1：启动 Mock（监听 4010）
node scripts/mock-openrouter.mjs 4010

# 终端 2：启动 API（指向 Mock）
cd apps/api
AUTH_MODE=dev STORE=memory OPENROUTER_API_KEY=test \
  OPENROUTER_BASE_URL=http://127.0.0.1:4010/v1 \
  VIDEO_PROVIDER_BASE_URL=http://127.0.0.1:4010/video \
  ALLOW_PRIVATE_NODE_URLS=true PORT=3000 \
  node dist/main.js

# 终端 3：运行测试
pnpm e2e
```

`pnpm e2e` 覆盖：

1. 健康检查、开发模式认证守卫、`/me`
2. 节点目录（含图片/视频/自定义节点能力）
3. 工作流 CRUD、保存、校验
4. 线性工作流运行（文本输入 → LLM → 输出）与 SSE 事件回放
5. 非法图校验拦截（缺必填输入）
6. 节点失败向所有下游传播（failed / skipped）
7. 分叉 DAG 合并（两路文本 → 拼接 → 输出）
8. 取消运行（长耗时节点中止 → run.canceled）
9. 权限隔离（他人访问工作流返回 403）
10. **M2 图片生成**：mock 返回 data URL 图片
11. **M2 视频生成**：submit/poll 异步任务 + 进度事件 + 视频 URL
12. **M2 自定义 HTTP 节点**：创建草稿 → 发布后进入节点目录 → 工作流调用成功 → 停用后移除 → 删除
13. **M3 Agent**：会话创建、生成工作流 JSON 并通过校验、图片需求生成图片节点、他人访问 403
14. **M4 应用层**：发布应用 → 市场列表/搜索 → 应用详情 → 缺参校验 → 应用运行（SSE 结果）→ 我的运行记录 → Remix → 下架后市场隐藏且他人不可访问

其他检查：

```bash
pnpm --filter @wf/graph-validator test   # 图校验器单元测试（node:test）
pnpm --filter @wf/web typecheck          # 前端 TypeScript 类型检查
```

## API 一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查（公开） |
| GET / PATCH | `/api/me` | 当前用户资料 |
| GET | `/api/nodes`、`/api/nodes/:id`、`/api/nodes/categories` | 节点目录（内置 + 已发布自定义节点） |
| GET | `/api/workflows`、`POST /api/workflows` | 工作流列表 / 创建 |
| GET / PATCH / DELETE | `/api/workflows/:id` | 详情 / 保存 / 删除 |
| POST | `/api/workflows/:id/validate` | 校验图 |
| POST / GET | `/api/workflows/:id/runs` | 创建运行 / 运行历史 |
| GET | `/api/runs/:runId`、`/api/runs/:runId/events` | 运行详情 / SSE 事件流 |
| POST | `/api/runs/:runId/cancel` | 取消运行 |
| GET | `/api/node-packages/mine` | 我的自定义节点包 |
| POST | `/api/node-packages` | 创建节点包（声明式 HTTP 节点） |
| POST | `/api/node-packages/:id/publish`、`/disable` | 发布 / 停用节点包 |
| DELETE | `/api/node-packages/:id` | 删除节点包 |
| POST / GET | `/api/agent/sessions`、`/api/agent/sessions/:id` | 创建 / 获取 Agent 会话 |
| POST | `/api/agent/sessions/:id/messages` | 发送需求生成/修改工作流 |
| GET | `/api/apps`、`/api/apps/mine` | 应用市场（已发布）/ 我的应用 |
| POST | `/api/apps` | 由工作流发布应用（草稿） |
| GET / PATCH | `/api/apps/:slug`、`/api/apps/:id` | 应用详情 / 更新 |
| POST | `/api/apps/:id/publish`、`/unpublish` | 上架 / 下架 |
| POST / GET | `/api/apps/:slug/runs` | 运行应用 / 我的应用运行记录 |
| POST | `/api/apps/:slug/remix` | 复制应用工作流到我的工作流 |

## 环境变量

| 变量 | 说明 |
|---|---|
| `AUTH_MODE` | `dev`（x-dev-user-id 请求头）/ `supabase` |
| `STORE` | `memory` / `supabase` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase 配置 |
| `OPENROUTER_API_KEY` | OpenRouter 密钥（LLM / 图片 / Agent） |
| `OPENROUTER_BASE_URL` | 默认 `https://openrouter.ai/api/v1` |
| `OPENROUTER_DEFAULT_MODEL` | 默认 LLM 模型 |
| `OPENROUTER_IMAGE_MODEL` | 默认图片模型 |
| `VIDEO_PROVIDER_BASE_URL` / `VIDEO_PROVIDER_API_KEY` | 异步视频服务适配器 |
| `ALLOW_PRIVATE_NODE_URLS` | 自定义 HTTP 节点是否允许 http/内网地址（生产请设为 `false` 且 `NODE_ENV=production`） |

## 原生 iOS App（Objective-C / UIKit）

除了上述 Web 前端，仓库已提供纯 Objective-C 原生 iOS 客户端：[apps/ios-objc/README.md](apps/ios-objc/README.md)。

- 纯 UIKit 原生页面（登录、工作流列表、节点画布、属性/运行面板、AI Agent 对话、发布、应用市场、应用运行、自定义节点包、我的），无 WebView；
- 直接调用同一套 NestJS API，支持 dev 与 Supabase 登录；
- GitHub Actions 自动在 macOS runner 上编译、打包未签名 IPA；配置 Apple Developer Secrets 后可自动上传 TestFlight；
- 后端可用根目录 `Dockerfile` 构建镜像，并通过 `.github/workflows/backend.yml` 推送 GHCR / 触发部署钩子；
- 详细构建、TestFlight 配置、后端云端部署与 App 操作说明见 [apps/ios-objc/README.md](apps/ios-objc/README.md)。

## 后续可演进方向

- 执行引擎拆分为独立 Worker（BullMQ + Redis），支持队列优先级与水平扩容
- 自定义节点脚本沙箱（isolated-vm / 独立容器池）与开发者中心审核流
- 图片/视频资产转存 Supabase Storage 并签名访问（当前直接传递 URL / data URL）
- 应用输入/输出映射可视化配置、应用分析、评论收藏、API 对外调用
- 计费与配额（credit_ledger 表已就绪）、内容审核、可观测性（OpenTelemetry）
- PWA / 手机端封装
