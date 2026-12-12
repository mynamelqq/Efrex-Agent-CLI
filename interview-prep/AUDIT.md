# 项目审计与知识地图

## 已由源码确认

- 业务定位：`README.md` 把项目定义为终端 AI 编码助手；入口 `index.tsx` 初始化 Ink、配置与启动界面。目标用户“开发者”来自 README，具体活跃用户数未知。
- 主链路：`src/utils/processUserInput/processUserInput.ts:67` 处理输入；`src/query.ts:124` 的 `queryLoop` 管理多轮、上下文与轮数限制；`src/services/api/openai/index.ts:180` 将内部消息和工具 schema 转换后进行流式请求。其他模型有独立 provider 代码，不能用 OpenAI 分支代替所有 provider 的细节。
- 工具与权限：`src/utils/permissions/permissions.ts:310` 提供权限检查入口；`src/tools/PowerShellTool/PowerShellTool.ts:290` 分别实现输入验证、权限检查和执行。MCP 的连接与调用见 `src/services/mcp/client.ts`，工作区包 `packages/mcp-client/src` 提供发现、连接和缓存。
- 上下文：`src/query.ts` 调用 `applyToolResultBudget`、`microcompactMessages`、`autoCompactIfNeeded`，并有 `blocking_limit` 分支。
- 会话：`src/utils/sessionStorage.ts:468` 写消息链，`:577` 读 transcript；入口解析 `--continue` / `--resume`。
- 工具并发：`src/services/tools/toolOrchestration.ts:32` 按 `isConcurrencySafe` 分组；`src/services/tools/StreamingToolExecutor.ts:30` 跟踪排队、执行、完成和产出状态。`src/services/tools/toolExecution.ts:136` 对工具名、schema、语义和权限逐层检查。
- 模型路由：`src/services/api/efrex.ts:93` 的 `queryModelWithStreaming` 是主循环调用的路由入口；非订阅路径根据 `Provider` 选择 OpenAI / Anthropic，订阅路径经 Efrex 代理。消息进入 provider 前有工具结果配对修复和媒体数量限制。
- 会话写队列：`src/utils/sessionStorage.ts:202` 按文件排队、批量写 JSONL；达到 1000 项时丢弃最旧任务并 resolve，故不能声称会话写入无损。
- 文件编辑：`src/tools/FileEditTool/FileEditTool.ts:77` 检查路径、大小、读后修改和旧字符串匹配；这是乐观冲突检测，不是原子事务。
- MCP 超时：`src/services/mcp/client.ts:873` 用 SDK timeout 与 `Promise.race` 双层约束。自建 timeout 的 `reject()` 没有提供 Error，属于需测试的错误传播风险。
- 技术栈：根 `package.json` 为 Bun、TypeScript、React、Ink、Anthropic SDK、OpenAI SDK、MCP SDK；测试采用 Bun。

## 架构图

```mermaid
flowchart LR
  User[终端用户] --> Ink[React / Ink UI]
  Ink --> Input[processUserInput]
  Input --> Loop[queryLoop]
  Loop --> Budget[上下文预算与压缩]
  Budget --> Provider[模型适配层]
  Provider --> LLM[外部 LLM API]
  Loop --> Gate[权限检查]
  Gate --> Tools[本地工具]
  Gate --> MCP[MCP 客户端及外部服务]
  Tools --> Loop
  MCP --> Loop
  Loop --> Transcript[本地会话日志]
```

## 关键请求时序

```mermaid
sequenceDiagram
  participant U as 用户
  participant I as Ink / 输入处理
  participant Q as queryLoop
  participant P as 模型适配器
  participant T as 权限与工具
  U->>I: 输入编码任务
  I->>Q: 消息与上下文
  Q->>Q: 预算、压缩、轮数检查
  Q->>P: 消息 + 工具 schema
  P-->>Q: 流式事件 / tool_use
  Q->>T: 工具请求
  T-->>Q: 结果或错误
  Q->>P: 下一轮消息
  P-->>I: 最终回答
  I-->>U: 终端显示
```

## 价值排序

P0：Agent 闭环、流式组装、权限边界、上下文治理、工具并发调度、工具验证与会话写队列。它们与代码紧密关联，并容易形成 5 层追问。P1：MCP 连接和超时、会话恢复、模型路由、API 重试、文件编辑冲突检测。P2：通用数据库、缓存与 MQ 知识，仅能作为扩展学习，当前审计未找到本项目对应实现，不纳入项目答辩。

## 待本人确认与审计限制

- 具体个人职责、开发时间、线上用户、并发量、性能指标、故障经历和业务收益均不能仅凭代码证明。
- 当前审计聚焦主调用链与关键组件，未对所有 provider、全部工具及测试逐行审计。具体取消、重试和权限绕过行为应结合针对性测试验证。
- 没有发现典型 Controller/DAO/关系型数据库业务结构；本项目是本地终端 Agent，而非传统 Web 后端。不得把 MySQL、Redis、MQ、RAG 或向量库说成当前已实现。
- `src/services/api/openai/index.ts` 中可见若干统计/观测辅助函数为空实现，面试时不能声称已具备完整成本统计或 tracing。`

## 简历逐条核对（用户提供的 Efrex Code 描述）

- **流式 Agent**：`src/query.ts:338-400` 在模型流尚在输出时接收完整 assistant 工具块并交给 `StreamingToolExecutor.addTool`。模型适配器先累积工具参数；不能说半截 `partial_json` 已被执行。没有独立实验数据证明延迟降低幅度。
- **工具状态机与顺序**：`src/services/tools/StreamingToolExecutor.ts:17,78,150,235` 的四态和并发安全判断已验证。非流式 `toolOrchestration.ts:119` 对上下文修改器按原始块顺序应用；流式安全工具的结果可随完成情况产出，简历中的“按原始顺序回填”应限定范围。
- **IDE 插件**：`efrex-code-extension/efrex-code-bridge/src/extension.ts:49-85,260-284` 启动本机动态端口 MCP SSE Server，并写入 PID、工作区和协议；端口位于锁文件名。`src/utils/ide.ts:490,628` 清理失效文件并通过工作区、环境端口、部分场景的祖先进程关系消歧。不能声称所有多窗口场景绝无误连。
- **IDE 上下文**：扩展发 `selection_changed` JSON-RPC 通知；`src/utils/attachments.ts:695-750` 把选中文本或打开文件路径转为附件。未选中时并不会自动把活动文件全文注入模型。
- **取消树**：`src/services/tools/StreamingToolExecutor.ts:43,177` 为 query→sibling→tool 三级；`src/utils/abortController.ts:71` 实现父到子传播。取消已提交的外部副作用无法自动回滚。
- **会话恢复**：`src/utils/conservationRecovery.ts:196` 过滤未配对工具调用并判断中断；`src/utils/sessionRestore.ts:80` 恢复会话元数据与文件历史初始状态。`src/utils/sessionStorage.ts:202` 的有界写队列会丢弃旧项；另一个 `restoreSessionStateFromLog` 的文件历史恢复代码处于注释中，不能说恢复无损或 exactly-once。
- **权限**：`src/utils/permissions/permissions.ts:400` 的决策顺序、`permissionsLoader.ts:32,142` 的多来源加载与持久化存在。简历两条权限描述重复，建议合并为一条。

## 面向完整项目面试的题目设计

`interview-prep/humanInterview.js` 从用户任务和项目动机开始，依次追问运行时与 UI 选型、请求链、工具安全、IDE 协议、会话、故障和验证。该组题目中的“为什么使用 Bun”等选型意图不能由依赖文件证明：源码只证实 Bun 用于 `dev`、`build`、`test`，并以 `target: 'bun'` 构建。回答将统一工具链视为可讨论的设计理由，同时标明当时个人决策需由本人确认。类似地，任何性能优势均要求同条件测量。
