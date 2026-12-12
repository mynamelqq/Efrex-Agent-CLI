import {trees} from './data.js';
import './resume.js';
import {answerDetails} from './answerDetails.js';

export const foundations = {
  orchestration: {
    name:'读写文件的串行屏障',
    question:'先把“屏障”想成什么？',
    plain:'想象三个人共用一份文件：A 和 B 只看内容，可以一起看；C 要改内容，必须等前面的人看完。C 修改期间，后面的人也不能按旧内容继续看。这个“先等前面完成、做完再放行后面”的位置，就是串行屏障。它是调度顺序，不是一把自动给文件加上的操作系统锁。',
    example:'模型依次提出 Read(config.ts)、Read(test.ts)、Edit(config.ts)、Read(config.ts)。前两次读取可并发；Edit 要等读取结束才开始；最后一次 Read 应看到编辑后的状态。若四个同时开始，最后一次可能读到旧版本。',
    actual:'非流式 runTools 在 toolOrchestration.ts 中以 isConcurrencySafe 把相邻安全调用分批，不安全调用串行。流式 StreamingToolExecutor 的 canExecuteTool 检查正在执行的工具：不安全调用只能在没有其他执行中工具时开始；它在队列里等待，并阻止后面的非安全调用越过。执行器以 queued、executing、completed、yielded 跟踪结果。',
    caveat:'实际是否“只读”由具体工具的 isConcurrencySafe(input) 声明决定；调度器不分析文件依赖图。多个安全调用的完成顺序也不保证等于原始请求顺序。不要把“串行屏障”说成数据库事务或全局文件锁。',
    spoken:'我把工具调用分成可以并发的安全调用和需要顺序的副作用调用。比如两个文件读取可以同时做，但编辑文件要等前面的读取结束，并让后续依赖它的操作在编辑后开始。代码里 runTools 按 isConcurrencySafe 分批，流式执行器根据正在执行的工具决定能否启动下一项。这降低不必要的串行等待，但正确性仍依赖工具对并发安全的声明。',
    evidence:['concurrency','streamtools']
  },
  ide: {
    name:'多窗口误连接如何处理',
    question:'为什么“找到一个能连的端口”还不够？',
    plain:'两个 VS Code 窗口都可能开着插件，各自在本机监听一个端口。CLI 若随便连接最近启动的窗口，就可能把 A 项目的选区当成 B 项目的上下文。解决过程要回答三件事：每个窗口怎样公布地址、怎样知道窗口还活着、怎样判断它属于当前 CLI。',
    example:'窗口甲打开 repo-A，监听 49101；窗口乙打开 repo-B，监听 49102。CLI 在 repo-A 下运行，应匹配甲的工作区。若两窗口都打开 repo-A，单靠路径无法消歧；从 VS Code 内置终端启动时，可进一步看 CLI 的父进程链是否指向对应 IDE，或使用继承的 SSE_PORT。',
    actual:'扩展 listen(0, 127.0.0.1) 取得动态端口，把 PID、workspaceFolders、transport=sse 写进“端口.lock”。CLI 清理已退出进程的旧文件；缺少 PID 或 WSL 中 PID 不可靠时还检查端口响应。随后比较 cwd 与工作区路径；在受支持内置终端里还检查 IDE PID 是否在 CLI 祖先链。路径比较处理 Unicode、Windows 盘符及 WSL。',
    caveat:'这些是降低误连接的筛选条件，不是数学意义上的唯一身份保证。普通外部终端、两个同工作区窗口、PID/端口复用都需要单独考虑。锁文件提供发现信息，连接后的握手才更适合确认实例身份。',
    spoken:'我在插件侧使用动态端口避免多个窗口争同一个端口，并写锁文件发布 PID、工作区和协议。CLI 先清理失效记录，再按当前工作目录匹配工作区；在 IDE 内置终端场景，进一步用环境端口或进程祖先链区分同工作区窗口。这样能减少误连，但外部终端等场景仍需承认边界。',
    evidence:['ideServer','ideLock','ideDetect']
  },
  mcpprotocol: {
    name:'MCP over SSE / JSON-RPC',
    question:'这三个名称各管哪一层？',
    plain:'MCP 是“客户端与工具服务约定能做什么、怎样发现与调用”的协议；JSON-RPC 是消息格式，里面有 jsonrpc、method、params，调用与响应还用 id 配对；SSE 是服务器沿一个 HTTP 长连接持续向客户端推送事件的传输方式。它们不是同义词：MCP 定义业务约定，JSON-RPC 定义消息形状，SSE 负责一条方向的传输。',
    example:'CLI 先 GET /sse 建立长连接。插件通过这个连接向 CLI 推送 selection_changed 通知。CLI 要给插件发 JSON-RPC 消息时，POST 到 /messages?sessionId=...。通知没有响应 id；请求如工具调用一般需要 id 对应结果。',
    actual:'extension.ts 创建 McpServer 与 SSEServerTransport。GET /sse 时创建一个 sessionId 并保存 server/transport；POST /messages 查 sessionId 后交给 transport.handlePostMessage。notifySelectionChanged 构造 {jsonrpc:"2.0", method:"selection_changed", params} 并发送 notification。',
    caveat:'SSE 本身是服务端到客户端的单向推送；“双向”来自 SSE 下行加 HTTP POST 上行，不能说一条 SSE 连接天然双向。JSON-RPC 只是消息约定，不负责可靠重试、鉴权或取消。该扩展监听 127.0.0.1，不能据此声称所有本地进程都被授权隔离。',
    spoken:'这里是分层设计。MCP 规定 CLI 与 IDE 插件如何通信，消息采用 JSON-RPC 格式；传输上，CLI GET /sse 建长连接接收插件推送，反方向用 POST /messages 发送消息，并靠 sessionId 找到对应会话。比如编辑器选区变化时，插件发 selection_changed 通知；它是事件，不是一次模型 API 调用。',
    evidence:['ideServer','ideEvents']
  },
  cancel: {
    name:'三级取消树与“后台残留”边界',
    question:'AbortController 到底能取消什么？',
    plain:'把一次 Agent 请求想成一个家族：最上层是整轮查询，中间层是一组工具，最下层是单个工具。父节点取消时，信号向子节点传；子节点出错时是否要让全家停，由调用方按原因决定。AbortController 只是发出“请停止”的信号，不会自动撤销已经写入的文件或杀掉不响应信号的进程。',
    example:'模型同时提出两个读取和一个写入。用户按中断键：根查询取消，兄弟组及单工具收到 signal；运行中工具若支持取消会尽快停，排队工具是否还进入清理路径需看执行器状态。若写入已经落盘，信号不能把文件恢复。若 tool_use 已出现在消息中，仍要补一个终止 tool_result，避免恢复时模型误以为调用还悬空。',
    actual:'StreamingToolExecutor 从 query 的 abortController 建 siblingAbortController，再为每个工具建 child controller 并传给 runToolUse。query.ts 将根 signal 传给模型流；中断时读取剩余工具结果或补齐缺失的 tool_result。createChildAbortController 实现父到子传播，并清理监听器。',
    caveat:'“避免后台残留、重复生成、上下文污染”是设计目标，不能说三级树单独保证这三件事。后台操作是否停看具体工具是否遵守 signal；重复副作用还需要幂等设计；上下文配对依赖 query.ts 的收尾与恢复逻辑。',
    spoken:'三级取消树把整轮、工具组、单工具分开管理。用户中断根查询时，信号传到下层，让可取消的模型请求和工具尽快停；主循环同时补齐工具结果，避免半轮对话进入下一次请求。但取消是协作机制，已落盘的文件不会回滚，也不能单靠它保证副作用不重复。我会分别测试取消传播、消息配对和工具幂等。',
    evidence:['abortTree','loop','resume']
  }
};

trees.push({id:'mcpprotocol',title:'MCP、SSE 和 JSON-RPC 分别是什么？',topic:'mcp',track:'AI',levels:[
 ['MCP 在项目中解决什么？','它让 CLI 与 VS Code 插件按统一协议建立会话、发送通知并扩展工具能力；具体传输在该插件里采用 SSE。','区分协议与实现','MCP','把 MCP 说成模型 API','看插件服务端'],
 ['SSE 为什么还要 POST？','SSE 的 GET 长连接只负责服务端推送；客户端给服务端的消息经 POST /messages，并用 sessionId 找到会话。','检查方向性','HTTP 长连接','说 SSE 天然全双工','画两条 HTTP 方向'],
 ['JSON-RPC 通知和请求有何区别？','通知包含 method 和 params、不期待响应；请求有 id，需要用同一 id 配对结果。selection_changed 在插件中是通知。','理解消息语义','请求/通知配对','把每次选区事件当工具调用','读 notifySelectionChanged'],
 ['断线重连后 sessionId 怎样？','新 GET /sse 会创建新 transport 和 sessionId；旧会话关闭后清理。客户端须按新会话地址发送消息。','考察会话生命周期','重连','继续使用旧 sessionId','读 handleRequest'],
 ['为什么不能声称它保证可靠与安全？','JSON-RPC 定义消息形状，SSE 定义传输，都不自动提供幂等、授权或持久化；这些要由应用和部署边界处理。','考察协议边界','可靠性与鉴权','把传输当安全机制','设计故障测试']
]});
answerDetails.mcpprotocol = [
 ['MCP 负责客户端与工具服务的能力约定。这里 VS Code 扩展创建 McpServer，CLI 通过连接取得 IDE 上下文；选区更新用 JSON-RPC 通知传输。','拆开回答“协议、消息格式、传输”，不要把 MCP 当成大模型本身。'],
 ['SSE 是响应流：GET /sse 后服务器保持连接并持续推送。客户端的反方向消息走 POST /messages?sessionId=...，由 transport.handlePostMessage 接收。','画两根箭头：GET 响应从插件到 CLI，POST 请求从 CLI 到插件。'],
 ['JSON-RPC 的 method 说明动作，params 携带参数。selection_changed 不要求返回值，所以是 notification；需要应答的请求还要 id 和对应 result/error。','如果每次光标移动都要求请求响应，会增加无意义的等待与状态管理。'],
 ['扩展在 GET /sse 时按 transport.sessionId 保存会话，onclose 删除；POST 先验证 sessionId 是否存在。断线后旧 ID 不能当作新连接使用。','重连应重新建会话，并重新推送当前编辑器状态，避免使用过期选区。'],
 ['MCP/JSON-RPC/SSE 都不替应用决定谁有权调用、调用是否幂等、断线后如何恢复。项目中的本机监听和工具权限提供部分边界，但不能据此推出完整安全保证。','面试官若追问重试与重复写入，应转向调用 ID、幂等键和日志，而不是只谈 SSE。']
];

// Start the relevant chains with a situation a new learner can picture.
trees.find(tree=>tree.id==='orchestration').levels[0][0]='模型要读两个文件、再修改其中一个，哪些动作能同时做？';
trees.find(tree=>tree.id==='ide').levels[0][0]='同时打开两个 VS Code 窗口，CLI 怎样找到正确的那个？';
trees.find(tree=>tree.id==='cancel').levels[0][0]='我按下中断后，模型和正在运行的工具会发生什么？';
