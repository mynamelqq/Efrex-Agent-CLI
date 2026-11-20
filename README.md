# ChatUI-CLI

![ChatUI-CLI Logo](public/efrex%20code.png)

**ChatUI-CLI** 是一个基于 Bun、TypeScript、React 和 Ink 的终端 AI 编码助手。它将模型的流式响应、工具执行、IDE 上下文、权限控制和会话恢复组织成一条可持续运行的 Agent 工作流：用户提出任务后，系统可以读取和修改项目文件、执行命令、调用 MCP 工具，并在终端中持续展示进度。

项目的重点是 **Agent Runtime 与终端交互的工程实现**。模型可以在生成响应的过程中发起工具调用；工具结果、取消信号和上下文变更需要可靠地回到后续模型轮次；长会话还要保持可恢复、可阅读。仓库包含 CLI 主程序、定制的 Ink 渲染实现，以及通过 MCP 连接 CLI 的 VS Code 扩展。

> 项目作者：**YaQi Li (Efrewew)**。本文描述仓库当前实现；涉及性能的表述为设计目标与实现机制，未使用未经验证的基准数据。

## 项目亮点

| 方向 | 关键实现 | 解决的问题 |
| --- | --- | --- |
| 事件驱动 Agent Runtime | 增量处理模型输出中的 `tool_use`，在调用块闭合后调度工具，并通过 `AsyncGenerator` 回传进度与结果 | 缩短模型生成与工具执行之间的串行等待 |
| Streaming Tool Executor | `queued → executing → completed → yielded` 状态跟踪；安全调用并发，非并发安全调用形成执行屏障 | 在并发吞吐与文件、上下文一致性之间取得平衡 |
| IDE 与 CLI 协同 | VS Code 扩展启动本地 MCP Server，通过动态端口和 Lockfile 发布实例信息 | 多窗口环境下识别对应工作区，减少误连接 |
| 结构化取消 | 查询、同批工具、单个工具组成 `AbortController` 层级 | 中断和错误发生时及时清理后台执行，维持调用结果配对 |
| 上下文与会话治理 | 超大工具输出外置、自动压缩、JSONL 会话记录与恢复 | 控制上下文增长，并支持长任务继续执行 |
| 终端渲染优化 | 节点位置缓存、局部重绘、虚拟滚动、`OffscreenFreeze` 和终端滚动区域优化 | 降低长会话中的重绘、闪烁与滚动历史残影 |

## 工作方式

```mermaid
flowchart LR
    U[用户输入 / IDE 上下文] --> Q[Agent 查询循环]
    Q --> P[模型 API 与流式事件]
    P -->|文本与进度| UI[Ink 终端界面]
    P -->|闭合的 Tool Use| E[Streaming Tool Executor]
    E --> G[权限判断与参数校验]
    G --> T[内置工具 / MCP 工具]
    T -->|进度与结果| E
    E -->|Tool Result 与上下文变更| Q
    Q <--> C[上下文压缩 / JSONL 会话]
    IDE[VS Code MCP Bridge] <--> Q
```

主循环位于 [`src/query.ts`](src/query.ts)。它接收模型流式事件，识别工具调用，将完成的调用交给 [`StreamingToolExecutor`](src/services/tools/StreamingToolExecutor.ts)，并将工具结果纳入后续轮次。工具的权限判断、执行和消息转换集中在 [`src/services/tools/`](src/services/tools/)；终端界面负责把中间状态和最终结果呈现给用户。

### 1. 流式工具调度

传统的“等模型完整输出，再依次执行工具”会让模型生成和工具执行完全串行。这里在流式响应期间收集已闭合的工具调用块，允许执行器尽早开始工作；执行进度和完成结果通过生成器持续回填到对话。模型流意外结束或用户中断时，查询循环还会处理已经出现的 `tool_use`，避免留下缺失的 `tool_result`。

执行器为每个调用维护 `queued`、`executing`、`completed`、`yielded` 四种状态，并依据工具的 `isConcurrencySafe` 判定安排并发。只读、安全的调用可以同时执行；可能修改文件或上下文的调用需要等待前面的执行结束。上下文修改器在适当的执行边界应用，结果按调度过程回传，避免并发任务互相覆盖状态。

**相关代码：** [`src/query.ts`](src/query.ts)、[`StreamingToolExecutor.ts`](src/services/tools/StreamingToolExecutor.ts)、[`toolExecution.ts`](src/services/tools/toolExecution.ts)。

### 2. VS Code 与 CLI 的双向上下文

仓库中的 [`efrex-code-bridge`](efrex-code-extension/efrex-code-bridge/) 是独立的 VS Code 扩展。扩展在编辑器进程启动绑定于本机的 MCP over SSE 服务，并将动态端口、PID、工作区目录及传输方式写入 Lockfile。CLI 根据工作区路径、进程关系与端口可用性筛选实例，并清理失效 Lockfile；连接后，编辑器选择变化会以通知形式同步文件路径、选区范围和选中文本。

这种连接方式面向一个常见问题：同一台机器上可能同时打开多个编辑器窗口。仅依赖固定端口或“最近启动的窗口”不足以确定当前终端对应的项目，因此发现流程把工作区匹配作为连接判断的一部分。IDE 连接进入动态 MCP 配置后，CLI 可以获取编辑器上下文并调用扩展暴露的能力。

**相关代码：** [`extension.ts`](efrex-code-extension/efrex-code-bridge/src/extension.ts)、[`src/utils/ide.ts`](src/utils/ide.ts)、[`useIDEIntegration.tsx`](src/hooks/useIDEIntegration.tsx)、[`useIdeSelection.ts`](src/hooks/useIdeSelection.ts)。

### 3. 取消、权限与执行边界

模型请求使用查询级取消信号；Streaming Tool Executor 在此基础上建立同批工具与单工具的子 `AbortController`。用户中断、流式回退或工具权限拒绝发生时，取消原因能够沿执行链传播，并触发相应的清理与结果收尾。这个设计关注的是**中断后的状态一致性**：后台工作应停止，已经进入对话的工具调用应得到对应结果，后续模型轮次不应接收失效的工具输出。

工具权限支持 `allow`、`ask`、`deny` 规则。规则可以按工具及调用内容匹配，并从不同设置来源加载；需要交互确认的调用通过终端权限界面处理。文件与命令工具还会在自身的 `checkPermissions` 中进行输入相关的判断。

**相关代码：** [`abortController.ts`](src/utils/abortController.ts)、[`permissions.ts`](src/utils/permissions/permissions.ts)、[`permissionsLoader.ts`](src/utils/permissions/permissionsLoader.ts)、[`useCanUseTool.tsx`](src/hooks/useCanUseTool.tsx)。

### 4. 长会话的上下文与持久化

Agent 在长任务中容易积累大段命令输出、文件内容和历史消息。项目对超大工具结果进行持久化，以摘要或引用代替完整内容进入模型上下文；自动压缩根据上下文窗口和预计增长决定何时摘要历史，并保留任务继续所需的信息。

会话以 JSONL 保存。恢复流程不仅加载消息，还处理压缩边界、文件历史快照与会话元数据，使 `/resume` 和 `--continue` 能尽量延续之前的任务状态。对中断或异常结束的轮次，恢复逻辑关注 `tool_use` 与 `tool_result` 的配对，减少重复调用和无效上下文。

**相关代码：** [`toolResultStorage.ts`](src/utils/toolResultStorage.ts)、[`autoCompact.ts`](src/services/compact/autoCompact.ts)、[`sessionStorage.ts`](src/utils/sessionStorage.ts)、[`sessionRestore.ts`](src/utils/sessionRestore.ts)。

### 5. 面向长对话的终端渲染

终端 UI 的难点不仅是绘制组件，还包括原生 scrollback：一旦某一行离开可写视口，后续 diff 无法像浏览器 DOM 那样原地修改它。权限弹窗、选择器或欢迎卡片在短长状态之间切换时，错误的布局变化可能把旧内容留在滚动历史中，表现为重复菜单、残影或闪烁。

项目在 Ink 渲染层维护节点布局缓存与变更范围，尽量复用未变化的画面；对滚动容器使用虚拟列表及终端滚动区域优化。主界面的静态前缀由 memoized 组件配合 `OffscreenFreeze` 保持稳定，局部交互通过固定高度布局减少滚动历史污染。渲染策略优先做原位 diff，而非依靠清屏后重画来掩盖问题。

**相关代码：** [`src/ink/`](src/ink/)、[`OffscreenFreeze.tsx`](src/components/OffscreenFreeze.tsx)、[`QueryApp.tsx`](src/QueryApp.tsx)、[`packages/@ant/ink/`](packages/@ant/ink/)。

## 功能范围

- **模型接入：** 主查询路径提供 Anthropic 与 OpenAI 协议分支；OpenAI 分支可通过自定义 Base URL 连接兼容接口。仓库内另有 Gemini 等协议的转换与流式适配模块，但不将其描述为主流程已完整接入的提供商。
- **内置工具：** 文件读取、编辑与写入，命令执行，搜索等工具位于 [`src/tools/`](src/tools/)；工具输入由 schema 校验，并接入统一权限与结果流程。
- **MCP 扩展：** 可加载用户、项目和本地范围的 MCP 配置，管理连接和工具；IDE Bridge 使用动态 MCP 配置接入。
- **交互命令：** 提供 `/model`、`/resume`、`/compact`、`/mcp`、`/status`、`/clear` 等命令，具体可用项以运行时配置为准。

## 快速开始

### 环境要求

- Bun 运行时；本仓库在 Windows PowerShell 中建议直接调用 `C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe`，以避开脚本执行策略问题。
- 可访问的模型 API 与对应凭据。

在仓库根目录安装依赖：

```powershell
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' install
```

以下是使用 OpenAI 协议分支的 PowerShell 示例。`BASE_URL` 仅在连接自定义兼容服务时设置；具体模型可在应用内通过 `/model` 选择。

```powershell
$env:Provider = 'OPENAI'
$env:AUTH_TOKEN = '<your-api-key>'
# $env:BASE_URL = 'https://your-endpoint.example/v1'
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run dev
```

使用 Anthropic 协议分支时，将 `Provider` 设为 `ANTHROPIC`，并根据所用服务配置凭据与可选的 `BASE_URL`。项目也提供登录流程；具体认证方式取决于运行环境与服务端配置。

```powershell
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run build
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run start
```

> VS Code 上下文功能需要运行仓库内的扩展工程；CLI 本身可以独立使用。扩展源码与构建脚本位于 [`efrex-code-extension/efrex-code-bridge/`](efrex-code-extension/efrex-code-bridge/)。

## 代码导读

```text
ChatUI-Cli/
├── index.tsx                         # CLI 入口
├── src/
│   ├── QueryApp.tsx                  # 主交互界面
│   ├── query.ts                      # Agent 查询循环
│   ├── tools/                        # 内置工具
│   ├── services/
│   │   ├── api/                      # 模型请求与流式适配
│   │   ├── tools/                    # 工具调度、执行与结果编排
│   │   ├── mcp/                      # MCP 配置和连接管理
│   │   └── compact/                  # 上下文压缩
│   ├── ink/                          # 终端渲染与滚动优化
│   ├── components/                   # React / Ink 组件
│   └── utils/                        # 会话、权限、IDE 等基础设施
├── packages/@ant/
│   ├── ink/                          # 工作区 Ink 实现与文档
│   └── model-provider/               # 模型协议转换模块
├── efrex-code-extension/
│   └── efrex-code-bridge/            # VS Code MCP 扩展
├── test/                              # 独立诊断脚本
└── public/                            # 静态资源
```

技术栈：**TypeScript（ESM、strict）**、**Bun**、**React 19 / Ink**、**Anthropic SDK / OpenAI SDK**、**MCP SDK**、**Zod**。

## 开发与验证

```powershell
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run dev
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run build
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' test
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run test/test-glob.ts
```

单元测试主要位于各模块旁的 `__tests__/`；`test/` 中的脚本用于独立诊断。涉及终端 UI 的修改还应在较小终端高度下检查界面从短到长、再从长到短的切换，观察是否出现重复帧或 scrollback 残影。详细的仓库约定见 [`AGENTS.md`](AGENTS.md)。

## 作者与许可

作者：**YaQi Li (Efrewew)**。仓库 `package.json` 标记为 `UNLICENSED`；如需使用或复用代码，请先确认授权范围。
