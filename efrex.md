# Efrex (ChatUI-CLI)

> 一个由 **YaQi Li (Efrewew)** 开发的终端 AI 编码助手（Terminal Agent）。
> 项目代号 **Efrex**，二进制入口为 `efrex` / `chatUI` / `ChatUI-Cli`。

## 一、项目定位

Efrex 是一个运行在终端里的 AI 编码助手，采用 **React + Ink** 构建 REPL 式交互界面，支持与多个大语言模型（Anthropic Claude、OpenAI GPT、Gemini、Grok 等）对话，并具备完整的 **Agent 工具调用能力**（读写文件、执行命令、搜索网页、编辑代码等）。

它从 Claude Code 的架构中学习并重构而来，目标是打造一个**可自托管、可定制计费、可扩展**的终端 Agent 产品，并配套登录认证、套餐计费、IDE 桥接等商业化能力。

## 二、核心特性

- 🤖 **多模型支持**：OpenAI / Anthropic / Gemini / Grok，通过 `Provider` 环境变量切换，统一走 Anthropic 消息范式，请求时再转换为各厂商格式
- 🛠️ **Agent 工具系统**：内置 Bash、FileRead、FileWrite、FileEdit、Glob、Grep、WebSearch、WebFetch、WebScrape、PowerShell、MCP 等工具，每个工具带 Zod schema 校验与权限检查
- 🎨 **终端 UI**：基于自研魔改版 Ink（`@ant/ink`），支持流式输出、Markdown 渲染、结构化 diff、权限弹窗、进度动画
- 📦 **上下文管理**：autoCompact / microCompact / reactiveCompact 多级压缩，自动估算 token 并触发压缩，支持 `[1m]` 长上下文模型后缀
- 🔒 **权限控制**：default / acceptEdits / passthrough / plan 等权限模式，规则化 allow/deny 列表，交互式权限确认
- 💰 **使用统计与计费**：providerUsage 追踪用量、成本估算、余额轮询；配套登录认证（OAuth）与套餐计费服务
- 🔁 **会话管理**：会话持久化（jsonl）、`--continue` / `--resume` 恢复、历史记录、粘贴长文本占位符
- 🧩 **MCP 支持**：MCP 客户端、SSE transport、插件式 MCP 服务器（如 firecrawl）
- 🖥️ **IDE 桥接**：`efrex-code-bridge` VS Code 扩展，通过 MCP/SSE 把当前文件、选区实时推送到终端右下角

## 三、技术栈

| 类别 | 选型 |
|------|------|
| 运行时 | Bun（唯一运行时，`bun --hot` 直接跑 TSX） |
| 语言 | TypeScript（strict，ESM，`.js` 后缀导入） |
| UI | React 19 + 自研魔改 Ink（`@ant/ink`，Yoga 布局 + 增量 diff 渲染） |
| AI SDK | `@anthropic-ai/sdk`、`openai` |
| 校验 | Zod v4（`zod/v4` 路径） |
| 构建 | `bun build`（scripts/build.ts），tsup 备用 |
| 测试 | `bun test`（Jest 兼容 API） |
| 格式化 | Prettier（tabs、tabWidth 4、单引号、无尾逗号） |

## 四、目录结构

```
ChatUI-Cli/
├── index.tsx                  # 入口：参数解析、初始化、渲染 <Launcher />
├── src/
│   ├── launcher.tsx           # 工作目录信任确认 → <QueryApp />
│   ├── QueryApp.tsx           # 主应用：输入循环、消息渲染、工具执行 UI、命令解析
│   ├── query.ts               # Agent 主循环编排（流式响应 + 工具调用 + 压缩恢复）
│   ├── Tool.ts                # 工具类型定义、Zod schema、权限上下文
│   ├── tools.ts               # 内置工具注册表
│   ├── commands.ts            # 斜杠命令注册（/model /effort /theme /clear /resume /exit /status /mcp /compact /login /logout）
│   ├── components/            # React 组件（消息、权限弹窗、shell、diff、MCP 面板等）
│   ├── services/
│   │   ├── api/               # 模型 API 通信（efrex.ts 编排，openai/ 与 anthropic/ 实现）
│   │   ├── tools/             # 工具编排（toolOrchestration、StreamingToolExecutor）
│   │   ├── compact/           # 消息压缩（compact / autoCompact / microCompact / reactiveCompact）
│   │   ├── mcp/               # MCP 客户端与连接管理
│   │   ├── oauth/             # OAuth 登录认证
│   │   └── providerUsage/     # 用量统计、成本估算、余额轮询
│   ├── state/                 # AppState 状态管理（自定义 store + useSyncExternalStore）
│   ├── tools/                 # 各工具实现（BashTool、FileEditTool、WebSearchTool 等）
│   ├── commands/              # 各斜杠命令实现
│   ├── hooks/                 # React hooks（useQueueProcessor、usePasteHandler、useIDEIntegration 等）
│   ├── ink/                   # 魔改版 Ink 渲染引擎（layout、termio、events、components）
│   ├── utils/                 # 工具函数（settings、permissions、shell、git、messages 等）
│   ├── skills/                # 内置 skill（verify 等）
│   └── package/message.ts     # 统一消息类型（Anthropic 范式）
├── packages/
│   ├── @ant/ink/              # 自研魔改版 Ink 终端 UI 库
│   ├── @ant/model-provider/   # 模型提供方抽象层（providers、hooks、client 依赖注入）
│   ├── agent-tools/           # Agent 工具包
│   ├── mcp-client/            # MCP 客户端
│   └── color-diff-napi/       # 原生颜色 diff 工具
├── efrex-code-extension/      # VS Code 桥接扩展（efrex-code-bridge）
├── scripts/                   # dev.ts / build.ts / defines.ts（编译期常量注入）
├── public/                    # 静态资源
└── fixtures/                  # 测试夹具
```

## 五、核心架构

### 1. 启动链路

```
index.tsx
  ├─ 解析参数（--continue / --resume / -v / -n）
  ├─ createRoot() 创建 Ink 根
  ├─ showSetupScreens() 引导页
  ├─ init() 初始化配置（环境变量、主题）
  ├─ setup() 设置 cwd / projectRoot
  ├─ 加载命令 getCommands()
  ├─ （可选）loadConversationForResume() 恢复会话
  └─ render(<StartupGate><Launcher /></StartupGate>)
        └─ 信任确认 → <AppStateProvider><QueryApp /></AppStateProvider>
```

### 2. 用户输入链路

```
PromptInput → handlePromptSubmit → executeUserInput → processUserInput
  ├─ processSlashCommand   （/model 等斜杠命令）
  ├─ processBashCommand    （! 前缀执行终端命令）
  └─ processTextPrompt     （正常对话 → query()）
```

### 3. Agent 主循环（query.ts）

```
query() 编排：
  normalizeMessagesForAPI → queryModelWithStreaming（流式）
    → 收集 tool_use → runTools / StreamingToolExecutor 并发执行
    → 工具结果回填 → 继续下一轮
  ├─ autoCompactIfNeeded / reactiveCompact / microCompact 上下文压缩
  ├─ 413 PromptTooLong 恢复（压缩后重试同一轮）
  └─ max_output_tokens 恢复
```

### 4. 模型提供方抽象（@ant/model-provider）

- 统一 **Anthropic 消息范式**，请求时转换为 OpenAI / Gemini / Grok 格式
- `registerClientFactories()` / `registerHooks()` 依赖注入，解耦主项目与模型层
- `efrex.ts` 是编排层，按 `Provider` 环境变量分发到 `openai/` 或 `anthropic/` 实现
- 支持 withRetry 重试（429/529 指数退避 + 抖动）、thinking 配置、fallback 模型

### 5. 状态管理

- `AppStateStore.ts` 定义 AppState（settings、mcp、inbox、effort、fileHistory、toolPermissionContext、plugins 等）
- 自定义 store（`store.ts`）+ `useSyncExternalStore` 订阅切片
- `chokidar` 监听配置文件变化，`applySettingsChange` 同步到 AppState

### 6. 权限系统

- 权限模式：default / acceptEdits / passthrough / plan（Shift+Tab 切换）
- 规则化 allow/deny 列表（支持 `mcp__server` 前缀规则）
- 交互式权限确认：`ToolUseConfirm` 入队 → 前端 PermissionDialog 渲染 → 回调 resolve

## 六、开发命令

```bash
bun install              # 安装依赖（Bun workspace monorepo）
bun run dev              # 开发模式（热重载）
bun run dev:continue     # 开发模式 + 继续上次会话
bun run dev:resume       # 开发模式 + 恢复指定会话
bun run build            # 构建到 dist/index.js
bun run start            # 运行构建产物
bun test                 # 运行测试
bun run format           # Prettier 格式化
```

> 注意：Windows 下因 PowerShell 执行策略，建议使用 `C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe`。

## 七、应用内命令

| 命令 | 说明 |
|------|------|
| `/model` | 切换模型（sideQuery 验证后切换） |
| `/effort` | 调整思考强度 |
| `/theme` | 主题切换 |
| `/clear` | 清除会话/缓存 |
| `/resume` | 恢复会话 |
| `/compact` | 手动压缩上下文 |
| `/mcp` | MCP 服务器管理 |
| `/status` | 账户与用量状态 |
| `/login` / `/logout` | 登录 / 退出（第三方或本平台） |
| `/exit` | 退出 |

## 八、当前状态与路线图

### 已完成
- ✅ Agent 主循环、流式输出、工具调用与并发编排
- ✅ 多模型支持（OpenAI / Anthropic / Gemini / Grok）
- ✅ 上下文多级压缩（auto / micro / reactive compact）
- ✅ 权限系统与交互式确认 UI
- ✅ 会话持久化与 `--continue` / `--resume` 恢复
- ✅ 斜杠命令体系与命令队列
- ✅ MCP 客户端与插件支持
- ✅ OAuth 登录认证 + 套餐计费（配套 SpringBoot 后端与网页）
- ✅ IDE 桥接（VS Code 扩展，实时选区推送）
- ✅ 内置 skill（verify）

### 进行中 / 待办
- 🔄 MCP 服务完善（斜杠命令 compact 等）
- 🔄 工具细节打磨（BashTool / PowerShellTool 的安全检查、后台任务等）
- 🔄 产品化：打包、发布、网站部署、运营、域名
- 🔄 定制 coding plan 服务（中转站 API + 月度套餐 + 免费额度）

## 九、开发约定

- **代码风格**：TypeScript strict、ESM、`.js` 后缀导入、Prettier（tabs、tabWidth 4、单引号、无尾逗号）
- **命名**：组件/类 `PascalCase`，函数/变量 `camelCase`，文件描述性命名（如 `WebFetchTool.ts`）
- **测试**：`*.test.ts` 放在 `__tests__/` 目录，`test/` 放手动/探索脚本
- **提交规范**：简短命令式主题，常以中文，前缀受影响子系统（如 `feat(tools): ...`）
- **终端 UI 约束**：优先原地 diff 更新与稳定布局树，避免 `forceRedraw` / 清屏 / 额外整帧重绘；静态前缀用 memoized `OffscreenFreeze` 包裹；避免滚动区残影（详见 AGENTS.md / CLAUDE.md）

## 十、参考与致谢

- 架构参考：Claude Code（`C:\Users\efrew\Desktop\Claude\claude-code-main\`）
- 作者：**YaQi Li (Efrewew)** · <Efrewew88855@outlook.com> · github.com/mynamelqq
