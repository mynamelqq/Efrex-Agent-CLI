# MCP 本地联调

在仓库根目录用 PowerShell 执行。先安装仓库依赖，确保 Node.js 在 PATH 中。

```powershell
$bun = 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe'
& $bun test src/services/mcp/__tests__/transport.test.ts
& $bun test/mcp-transports.ts
```

第二条命令使用临时配置目录，依次启动和关闭本地服务。它会检查工具发现、调用、资源读取、重连、OAuth 回调的 state 校验、授权后重新连接和本地登出。无需真实账号。请先空出 3000、3102、3105、3106 端口。OAuth 测试通过脚本模拟浏览器重定向。

## 手动测试

在第一个终端选择一条服务启动命令。官方 HTTP、SSE 和 OAuth 示例默认占用同一个端口，切换前用 Ctrl+C 停止前一个进程。官方示例只适合在受控开发环境运行。

```powershell
$sdk = 'node_modules/@modelcontextprotocol/sdk/dist/esm/examples/server'
node "$sdk/simpleStreamableHttp.js"
node "$sdk/simpleSseServer.js"
node "$sdk/simpleStreamableHttp.js" --oauth --oauth-strict
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' test/mcp-ws-example.ts
```

在第二个终端构建 CLI，然后选择对应的命令。每条 add 都会在当前项目的本地配置中保存一条记录，只需添加一次。

```powershell
$bun = 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe'
& $bun run build
& $bun dist/index.js mcp add -t http demo-http http://localhost:3000/mcp
& $bun dist/index.js mcp add -t sse demo-sse http://localhost:3000/mcp
& $bun dist/index.js mcp add -t http demo-oauth http://localhost:3000/mcp
& $bun dist/index.js mcp add -t ws demo-ws ws://127.0.0.1:3102/mcp
& $bun dist/index.js mcp list
& $bun dist/index.js mcp check demo-http
```

将 check 后面的名称换成正在运行的服务。OAuth 示例使用以下命令，或在交互界面输入 `/mcp`，选择服务后选择 Authenticate in browser。

```powershell
& $bun dist/index.js mcp auth demo-oauth
& $bun dist/index.js mcp check demo-oauth
& $bun dist/index.js mcp logout demo-oauth
```

OAuth 回调使用 `http://127.0.0.1:<port>/callback`。可在添加服务时指定 `--callback-port` 和 `--client-id`。当前凭据存储使用本机明文 .credentials.json。logout 清除本地 OAuth 登录，保留预注册客户端配置，不会撤销服务端授权。

静态令牌可通过 `-H 'Authorization: Bearer ${MCP_TOKEN}'` 引用环境变量。PowerShell 单引号能防止密钥在写入配置前被展开。使用浏览器 OAuth 时应移除静态 Authorization。动态 headersHelper 命令需输出字符串键值组成的 JSON 对象，项目和本地配置中的命令仅在已信任的工作目录执行。
