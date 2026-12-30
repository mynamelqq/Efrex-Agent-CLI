// Run from the repo root in a fresh Bun process. The SDK legacy SSE demo uses port 3000.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import type { ScopedMcpServerConfig } from '../src/services/mcp/types.js';
import type { ToolUseContext } from '../src/Tool.js';

const home = mkdtempSync(join(tmpdir(), 'efrex-mcp-'));
process.env.Efrex_CONFIG_DIR = home;
process.env.CONFIG_DIR = home;
process.env.MCP_TIMEOUT = '5000';
const { clearServerCache, reconnectMcpServerImpl } =
	await import('../src/services/mcp/client.js');
const { authorizeMcp } = await import('../src/services/mcp/authorize.js');
const { McpOAuthProvider } =
	await import('../src/services/mcp/oauthProvider.js');
const { getEmptyToolPermissionContext } = await import('../src/Tool.js');

async function run(mode: 'http' | 'sse' | 'oauth' | 'ws') {
	const ws = mode === 'ws';
	const sse = mode === 'sse';
	const oauth = mode === 'oauth';
	const script = sse ? 'simpleSseServer' : 'simpleStreamableHttp';
	const proc = spawn(
		ws ? process.execPath : 'node',
		ws
			? ['test/mcp-ws-example.ts']
			: [
					'node_modules/@modelcontextprotocol/sdk/dist/esm/examples/server/' +
						script +
						'.js',
					...(oauth ? ['--oauth', '--oauth-strict'] : [])
				],
		{
			windowsHide: true,
			env: { ...process.env, MCP_PORT: '3105', MCP_AUTH_PORT: '3106' }
		}
	);
	const exit = once(proc, 'exit');
	const config: ScopedMcpServerConfig = {
		type: ws ? 'ws' : sse ? 'sse' : 'http',
		scope: 'dynamic',
		url: ws
			? 'ws://127.0.0.1:3102/mcp'
			: sse
				? 'http://localhost:3000/mcp'
				: 'http://localhost:3105/mcp'
	};
	try {
		await Promise.race([
			new Promise<void>(resolve =>
				proc.stdout.on('data', b => {
					if (
						String(b).includes(
							ws
								? 'ws://127.0.0.1:3102'
								: 'listening on port ' + (sse ? 3000 : 3105)
						)
					)
						resolve();
				})
			),
			exit.then(() => {
				throw Error('Demo exited, check port availability');
			}),
			new Promise((_, reject) =>
				setTimeout(
					() => reject(Error('Demo start timeout')),
					8000
				).unref()
			)
		]);
		const connect = () => reconnectMcpServerImpl(mode, config);
		if (oauth) {
			const first = await connect();
			assert.equal(
				first.client.type,
				'needs-auth',
				JSON.stringify(
					first.client.type === 'failed'
						? first.client.error
						: first.client.type
				)
			);
			await authorizeMcp(
				mode,
				config,
				AbortSignal.timeout(10000),
				async url => {
					const callback = new URL(url).searchParams.get(
						'redirect_uri'
					)!;
					assert.equal(
						(await fetch(callback + '?state=bad&code=bad')).status,
						400
					);
					return (await fetch(url)).ok;
				}
			);
		}
		const result = await connect();
		const { client, tools, resources } = result;
		assert.equal(
			client.type,
			'connected',
			client.type === 'failed' ? client.error : 'connection failed'
		);
		const context = {
			abortController: new AbortController(),
			getAppState: () => ({
				toolPermissionContext: getEmptyToolPermissionContext(),
				mcp: { clients: [client], resources: { [mode]: resources } }
			})
		} as unknown as ToolUseContext;
		const call = async (name: string, input: Record<string, unknown>) => {
			const tool = tools.find(t => t.name === name);
			assert.ok(
				tool,
				'Missing ' + name + ' in ' + tools.map(t => t.name)
			);
			return (await tool.call(input, context)).data;
		};
		if (sse) {
			assert.ok(
				tools.some(t => t.name.endsWith('__start-notification-stream'))
			);
		} else if (ws) {
			assert.match(
				JSON.stringify(await call('mcp__ws__echo', { text: '你好' })),
				/你好/
			);
		} else {
			assert.match(
				JSON.stringify(
					await call('mcp__' + mode + '__greet', { name: 'MCP' })
				),
				/Hello, MCP/
			);
			assert.equal(resources?.length, 3);
			assert.match(
				JSON.stringify(await call('ListMcpResourcesTool', {})),
				/file1.txt/
			);
			assert.match(
				JSON.stringify(
					await call('ReadMcpResourceTool', {
						server: mode,
						uri: 'file:///example/file1.txt'
					})
				),
				/text/
			);
			assert.ok(result.commands.length > 0);
		}
		assert.equal((await connect()).tools.length, tools.length);
		if (oauth && config.type === 'http') {
			new McpOAuthProvider(mode, config).invalidateCredentials('all');
			assert.equal((await connect()).client.type, 'needs-auth');
		}
		console.log('PASS', mode, tools.length, 'tools');
	} finally {
		await clearServerCache(mode, config);
		proc.kill();
		await exit;
	}
}
try {
	for (const mode of ['http', 'sse', 'ws', 'oauth'] as const) await run(mode);
} finally {
	rmSync(home, { recursive: true, force: true });
}
