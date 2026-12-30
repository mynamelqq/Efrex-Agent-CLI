# Efrex Code · ChatUI-CLI

**我创建 Efrex Code（ChatUI-CLI）的初衷，是通过亲手搭建一个终端 AI 编程助手，更深入地学习 Claude Code 的 Agent 框架。**

Efrex Code 保留了单 Agent 运行时的大部分核心机制。你可以在终端里搜索和修改代码、审查工具请求、运行命令，也可以在退出后恢复会话，接着上次的任务继续工作。

![Efrex Code 终端录屏，从输入问题、允许单次读取，到展示 package.json 中的开发命令](public/readme/read.gif)

*模型响应由本地服务模拟，权限确认和文件读取由 CLI 实际执行。*

| 功能取舍 | 代表性功能 |
| --- | --- |
| **保留** | 单 Agent 运行时、工具调度、权限控制、会话持久化与恢复、上下文压缩、Skills、[MCP 与 VS Code](#mcp-与-vs-code) |
| **精简** | 检查点（Checkpoint）、遥测（Telemetry）等 |
| **省去** | 多 Agent 协同、对外提供的 Agent SDK 等 |

[交互预览](#交互预览) · [快速开始](#快速开始) · [交互命令](#交互命令) · [系统架构](#系统架构) · [工具执行机制](#工具执行机制) · [开发与验证](#开发与验证)

## 交互预览

**任务进度** · [TaskCreate](src/tools/TaskCreateTool/TaskCreateTool.ts) 创建任务并自动展开列表，[TaskUpdate](src/tools/TaskUpdateTool/TaskUpdateTool.ts) 更新状态。按 `Ctrl+T` 可收起或展开任务面板。

![终端任务面板逐项创建三条任务，显示待处理、运行中和已完成状态，最后汇总为 3 tasks · 3 done](public/readme/tasks.gif)

*本地模拟服务发出工具调用，CLI 实际创建并更新任务。演示仅改变任务状态，未执行列表中的开发工作。*

**调用内置技能** · 输入 `/ver`，从补全列表中选择 `/verify`，让助手验证代码改动。

![输入 /ver 后，内置技能 /verify 出现在补全列表首位](public/readme/skills.png)

**先规划再动手** · 用 `Shift+Tab` 切换到计划模式，先让助手梳理调用链和改动范围。

![计划模式下输入任务，底部状态栏显示 Plan Mode](public/readme/plan.png)

## 快速开始

请准备好 Git、Bun，以及可用的模型服务和凭据。已有仓库可直接从根目录安装依赖并启动。若要复现工具演示，服务和模型需要支持流式响应与工具调用。

```bash
git clone https://github.com/mynamelqq/Efrex-Agent-CLI.git
cd Efrex-Agent-CLI
bun install
bun run dev
```

### 首次连接模型

![首次启动向导中的第三方服务选项，可选择 OpenAI 或 Anthropic 兼容接口](public/readme/setup.png)

1. 在认证向导中选择 **3rd-party platform**，根据服务商提供的协议选择 OpenAI 或 Anthropic。
2. 填写服务地址、API Key 和模型 ID，按 Enter 逐项确认并保存。连接兼容服务时，按服务商给出的完整 Base URL 填写。
3. 查看工作目录的实际路径，确认你信任该目录后进入会话。用 `/model` 检查当前模型。
4. 在仓库根目录试着输入 **「读取 package.json，告诉我如何启动开发环境。」** 对照 [package.json](package.json) 的 `scripts.dev` 检查回答。

也可以在启动前设置环境变量。下面是 PowerShell 示例，密钥通过输入提示读取。

```powershell
$env:Provider = 'OPENAI'
$env:AUTH_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'API Key' -AsSecureString)).Password
# 使用兼容服务时，取消下一行注释并替换地址
# $env:BASE_URL = 'https://api.example.com/v1'
bun run dev
```

使用 Anthropic 协议时将 `Provider` 改为 `ANTHROPIC`，并使用对应的凭据、地址和模型。首次启动仍可能出现向导。若连接目标与预期不符，检查 `~/.efrex/settings.json` 中的 `env`，启动时[用户设置](src/utils/settings/settings.ts)可以覆盖同名环境变量。请勿将真实密钥写入仓库。

> Windows 上若 PowerShell 阻止执行 `bun.ps1`，可直接调用实际安装位置的 `bun.exe`，并确保其目录在 `PATH` 中。[开发脚本](scripts/dev.ts)还会通过命令名 `bun` 启动子进程。

## 交互命令

输入 `/` 查看当前可用命令。命令来自[命令注册表](src/commands.ts)、内置技能和动态加载的技能，实际列表随环境和配置变化。

![斜杠命令菜单显示会话分支、清空、压缩和推理投入等选项](public/readme/commands.png)

| 想做什么 | 操作 |
| --- | --- |
| 查看当前状态、选择模型或调整推理投入 | `/status`、`/model`、`/effort` |
| 先讨论方案再执行 | `/plan`，或用 `Shift+Tab` 切换模式 |
| 查看工具调用详情 | `Ctrl+O` 切换会话记录视图 |
| 从当前对话分出另一条思路 | `/branch [name]`，创建会话分支，与 Git 分支无关 |
| 恢复历史会话或回到先前的消息 | `/resume`、`/rewind` |
| 保留摘要继续工作，或清空当前对话 | `/compact [摘要要求]`、`/clear` |
| 管理外部工具、调整主题或退出 | `/mcp`、`/theme`、`/exit` |

在 `/theme` 中用方向键预览配色，按 Enter 确认或 Esc 取消。终端仅支持 16 色时，可选择 ANSI 主题。

![主题选择器提供深色、浅色、色盲友好和 ANSI 配色](public/readme/theme.png)

## 系统架构

[入口](index.tsx)创建终端根节点，处理首次配置、工作目录和会话恢复，再通过 [Launcher](src/launcher.tsx) 挂载 [QueryApp](src/QueryApp.tsx)。交互层负责接收输入与展示消息，[查询循环](src/query.ts)负责决定何时请求模型、执行工具和进入下一轮。

```mermaid
flowchart TD
    User["终端输入"] --> UI["QueryApp · React / Ink"]
    UI -->|本地命令| Cmd["命令与技能注册表"]
    UI -->|对话消息| Q["query · 查询循环"]
    Q --> API["模型适配层"]
    API <--> Model["OpenAI / Anthropic"]
    API -->|流式事件| Q
    Q -->|文本与工具进度| UI
    Q -->|tool_use| Exec["StreamingToolExecutor"]
    Exec --> Gate["参数校验与权限判断"]
    Gate <-->|需要确认| UI
    Gate -->|允许| Tools["内置工具 / MCP 工具"]
    Tools -->|进度与结果| Exec
    Exec -->|tool_result| Q
    Q <--> Context["上下文压缩与结果存储"]
    UI <--> Session["JSONL 会话记录与恢复"]
    IDE["VS Code Bridge"] -->|选区与文件路径| UI
```

| 源码入口 | 适合追踪的问题 |
| --- | --- |
| [模型分发](src/services/api/efrex.ts) · [OpenAI](src/services/api/openai/) · [Anthropic](src/services/api/anthropic/) | 服务商的流式响应怎样转换为对话事件？ |
| [工具契约](src/Tool.ts) · [工具注册表](src/tools.ts) · [具体实现](src/tools/) | 哪些工具会暴露给模型？它们接受什么输入？ |
| [查询配置](src/query/config.ts) · [查询循环](src/query.ts) | 何时启动调度器，什么时候继续请求模型？ |
| [终端组件](src/components/) · [Ink 入口](src/ink.ts) · [渲染实现](src/ink/) | 输入框、消息和权限面板怎样更新到同一屏幕？ |

## 工具执行机制

### 从 Read 追踪一次调用

![Read 权限面板，展示工具用途、实际文件路径和三种授权选项](public/readme/permission.png)

1. **声明能力。** [FileReadTool](src/tools/FileReadTool/FileReadTool.ts) 定义输入、校验、权限检查和读取逻辑。[工具注册表](src/tools.ts)将它与 Glob、Grep、Edit、Write、Bash 等工具组合起来。
2. **接收请求。** 查询循环从流式输出中取得完整的 `tool_use` 块，交给执行器。此时已经知道要调用的工具和参数，模型的整轮输出仍可继续。
3. **判断权限。** [执行逻辑](src/services/tools/toolExecution.ts)结合工具自身的检查与[权限规则](src/utils/permissions/permissions.ts)处理 `allow`、`ask`、`deny`。需要询问时，[权限面板](src/components/permissions/PermissionRequest.tsx)展示操作对象。图中的单次授权只针对这次请求。
4. **回传结果。** 执行器将进度交给界面，把结果与原调用 ID 配对。下一轮模型可以据此回答问题，也可以请求另一个工具。拒绝和执行失败也需要记录，避免下一轮收到悬空的调用。

### 哪些操作可以并行

[StreamingToolExecutor](src/services/tools/StreamingToolExecutor.ts) 分别记录每个调用的状态。工具执行完毕和查询循环取走结果是两个独立时刻。

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> executing : 满足并发条件
    executing --> completed : 执行结束
    completed --> yielded : 查询循环取走结果
    yielded --> [*]
```

调度器用解析后的输入调用 `isConcurrencySafe`。当新调用和所有运行中的调用都允许并发时，新调用可以立即开始。遇到需要独占执行的操作，队列会在这里等待。

例如，同一轮按顺序请求读取 A、读取 B、编辑 A、再读取 A。前两次读取可以重叠，编辑需要等它们结束，最后一次读取要等编辑完成。这样，最后一次读取才有机会看到更新后的文件。

查询循环在模型流期间取出已完成的结果，流结束后再等待剩余调用。关闭流式调度时，代码还保留 `runTools` 批处理路径。

### 中断怎样传递

查询、同批工具和单个工具通过[子 AbortController](src/utils/abortController.ts)关联。用户中断查询时，子任务会收到取消信号。流式请求回退时，执行器可以丢弃旧批次，避免旧结果混入重试。取消针对仍在进行的工作，已经写入磁盘的修改不会因此自动撤销。

## 长会话与终端渲染

**模型能看到多少内容？** [工具结果存储](src/utils/toolResultStorage.ts)可将超大输出保存到文件，在消息里保留预览和引用。[自动压缩](src/services/compact/autoCompact.ts)根据上下文预算判断是否需要压缩。也可以用 `/compact 保留已修改文件、测试结果和待办事项` 主动指定摘要重点。

**退出后怎样继续？** 输入 `/resume` 打开最近会话，选中一条记录后按 Enter 恢复。按 `Ctrl+A` 可以查看所有项目的会话。

![最近会话列表中保留了之前读取 package.json 的对话](public/readme/resume.png)

[会话存储](src/utils/sessionStorage.ts)默认在 `~/.efrex/projects/` 下按项目保存 JSONL 记录。[历史加载](src/utils/conservationRecovery.ts)和[会话恢复](src/utils/sessionRestore.ts)负责将记录重新组织为交互状态。也可以在启动时直接指定要恢复的会话。

```bash
bun run dev:continue                   # 继续最近的会话
bun run dev:resume "SESSION_ID"        # 替换为实际会话 ID
bun run dev:resume ./session.jsonl     # 或指定已有记录文件
```

**为什么确认后还会短暂显示 Applying…？** 主屏幕顶部的行滚入终端历史后，后续局部更新无法再覆盖它们。权限面板如果在确认时立即收起，又在工具结果到达时展开，就可能留下旧菜单。保留过渡行可以减少这次高度变化。欢迎卡片则由 [OffscreenFreeze](src/components/OffscreenFreeze.tsx) 整体包裹，便于渲染器复用静态区域。

## MCP 与 VS Code

[MCP 服务层](src/services/mcp/)管理外部服务连接和工具。CLI 可以独立运行。若需要编辑器上下文，还可以配合 [VS Code Bridge](efrex-code-extension/efrex-code-bridge/) 使用。

扩展在本机启动 MCP 服务，通过锁文件公布端口、进程和工作区信息。[实例发现逻辑](src/utils/ide.ts)会检查工作区和端口，帮助区分同时打开的多个窗口。连接建立后，[IDE 集成](src/hooks/useIDEIntegration.tsx)和[选区监听](src/hooks/useIdeSelection.ts)接收文件路径、范围和选中文本。

> Bridge 在本仓库中以 Git 子模块引用记录。若检出后该目录为空，需要另行取得扩展源码。基础 CLI 演示无需该扩展。

<details>
<summary><strong>源码学习路线图 · 从一个工具到完整的 Agent 运行时（点击展开）</strong></summary>

### 从一个 Ink 脚手架开始

我从 Node.js 生态里的 TypeScript + Ink 脚手架起步，用 Bun 运行和构建项目。最初创建工程用的是这条命令：

```bash
npx create-ink-app my-cli --typescript
```

我从零搭建工程，对照 Claude Code 源码，从一个个工具开始，逐步引入和适配代码。这个过程让我看清了模型、工具和权限系统如何协作，也让我理解了 Agent 怎样保存上下文，在下次启动时继续之前的任务。

### 八个阅读阶段

以「读取 `package.json`」为例，先读一个工具，再逐步扩大到整个运行时。图中的箭头表示**建议阅读顺序**。想对照程序实际运行时的数据流，可以跳到[系统架构](#系统架构)。

```mermaid
flowchart LR
    A["01 · 实现 Read"] --> B["02 · 注册工具"]
    B --> C["03 · 校验与授权"]
    C --> D["04 · 并发调度"]
    D --> E["05 · 模型事件"]
    E --> F["06 · 查询循环"]
    F --> G["07 · 会话恢复"]
    G --> H["08 · 完整运行时"]
```

| 阶段 | 源码入口 · 按阅读顺序排列 | 学习重点 |
| --- | --- | --- |
| **01 实现一个工具** | [FileReadTool.ts](src/tools/FileReadTool/FileReadTool.ts) | 从 `FileReadTool = buildTool(...)` 开始，跟踪 `file_path` 如何经过 `validateInput`，再由 `call` 读出文件内容。第一遍只看普通文本文件分支。 |
| **02 注册与筛选工具** | [Tool.ts](src/Tool.ts) → [tools.ts](src/tools.ts) | 对照 `Tool`、`ToolUseContext` 和 `buildTool` 理解工具的通用接口。再从 `getAllBaseTools` 追到 `getTools`，找出哪些规则会让已注册的工具对模型不可见。 |
| **03 校验与授权** | [toolExecution.ts](src/services/tools/toolExecution.ts) → [permissions.ts](src/utils/permissions/permissions.ts) → [useCanUseTool.tsx](src/hooks/useCanUseTool.tsx) | 从 `runToolUse` 跟踪一次调用。分别看参数无效、规则拒绝、需要用户确认三条路径，找出每条路径是否会进入工具的 `call`。 |
| **04 调度与取消** | [StreamingToolExecutor.ts](src/services/tools/StreamingToolExecutor.ts) → [abortController.ts](src/utils/abortController.ts) | 从 `addTool` 开始，观察 `isConcurrencySafe` 如何影响排队顺序。用「读 A、读 B、写 A」推演执行次序，再追踪用户中断时取消信号如何传到单个工具。 |
| **05 解析模型事件** | [efrex.ts](src/services/api/efrex.ts) → [openai/index.ts](src/services/api/openai/index.ts) → [streamAdapter.ts](src/services/api/openai/streamAdapter.ts) | 以 OpenAI 分支为例，从 `queryModelWithStreaming` 追到 `adaptOpenAIStream`，看分段到达的 `delta.tool_calls` 如何转换成内部的 `tool_use` 事件。 |
| **06 串起查询循环** | [query.ts](src/query.ts) → [toolExecution.ts](src/services/tools/toolExecution.ts) | 在 `queryLoop` 中定位 `addTool`、`getCompletedResults` 和 `getRemainingResults`。跟踪同一个调用 ID，找出 `tool_result` 何时进入下一轮模型请求，以及循环何时结束。 |
| **07 持久化与恢复** | [sessionStorage.ts](src/utils/sessionStorage.ts) → [conservationRecovery.ts](src/utils/conservationRecovery.ts) → [sessionRestore.ts](src/utils/sessionRestore.ts) → [autoCompact.ts](src/services/compact/autoCompact.ts) | 沿着 `recordTranscript`、`loadConversationForResume`、`processResumedConversation` 追踪会话的写入与恢复。再看 `autoCompactIfNeeded`，区分磁盘上的历史记录和本轮发给模型的上下文。 |
| **08 跑通完整的 Agent 运行时** | [index.tsx](index.tsx) → [launcher.tsx](src/launcher.tsx) → [QueryApp.tsx](src/QueryApp.tsx) → [query.ts](src/query.ts) | 从启动入口回到终端，在 `QueryApp` 中找到 `onSubmit` 和消费 `query()` 事件的 `for await` 循环。把输入、授权面板、读取进度和最终回答逐一对应到前七步。 |

**动手验证**：在仓库根目录复现演示，再用 `bun run dev:continue` 恢复会话。试着回答三个问题：哪个函数真正读取了文件？第二次模型请求比第一次多了什么？重新启动后，哪段代码把历史消息交回界面？

### 扩展阅读：Skills 与 MCP

读完第 02 阶段的工具注册表后，可以对照两种扩展方式。**Skills 提供完成任务的指令，MCP 服务提供可调用的外部工具。** 一个技能也可以指导模型在任务中使用这些工具。

| 路线 | 源码入口 | 学习重点 |
| --- | --- | --- |
| 内置技能 | [verify/SKILL.md](src/skills/bundled/verify/SKILL.md) → [verifyContent.ts](src/skills/bundled/verifyContent.ts) → [verify.ts](src/skills/bundled/verify.ts) → [bundled/index.ts](src/skills/bundled/index.ts) | 以 `/verify` 为例，对照技能正文、命令名称和 `userInvocable`，再看启动时如何注册这项技能。 |
| 项目技能 | [loadSkillsDir.ts](src/skills/loadSkillsDir.ts) → [commands.ts](src/commands.ts) → [processSlashCommand.tsx](src/utils/processUserInput/processSlashCommand.tsx) | 从 `.efrex/skills/<技能名>/SKILL.md` 追到 `createSkillCommand`，看元数据和正文如何生成命令，以及 `getPromptForCommand` 如何把调用参数带入提示词。 |
| MCP 工具 | [config.ts](src/services/mcp/config.ts) → [client.ts](src/services/mcp/client.ts) → [tools.ts](src/tools.ts) | 跟踪服务配置、连接和工具发现，再看 `assembleToolPool` 如何把外部工具与内置工具放进同一个工具列表。 |

</details>

## 开发与验证

| 命令 | 用途 |
| --- | --- |
| `bun run dev` | 通过 [dev.ts](scripts/dev.ts) 注入编译常量并启动源码入口 |
| `bun test` | 运行应用与工作区中的测试 |
| `bun test ./src/query/__tests__/modelSelection.test.ts` | 单独检查每轮请求是否使用当轮选定的模型 |
| `bun run build` | 按 [build.ts](scripts/build.ts) 的 Bun 目标构建到 `dist/` |
| `bun run start` | 运行构建产物 `dist/index.js` |

要添加工具，可以先对照 [FileReadTool](src/tools/FileReadTool/FileReadTool.ts) 实现输入校验、权限检查、并发声明和结果转换，再加入 [getAllBaseTools](src/tools.ts)。测试至少覆盖有效输入、无效输入、拒绝授权和中途取消。改动终端布局时，在较矮的窗口里反复打开和关闭权限面板，检查滚动历史中有没有重复的卡片或菜单。

## 作者与代码来源

**YaQi Li (Efrewew)** · [GitHub](https://github.com/mynamelqq)

本项目由作者独立搭建，参考并逐步引入了 Claude Code 源码中的部分实现。项目与 Anthropic 官方产品无隶属关系。[package.json](package.json) 标记为 `private` 和 `UNLICENSED`。使用、修改或分发代码前，请分别确认本项目及相关第三方代码的授权范围。
