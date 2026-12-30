import { expect, test } from 'bun:test';
import { createRemoteTransport, needsAuthentication } from '../transport.js';
import { ensureTransport } from '../utils.js';
import { getServerKey } from '../auth.js';

for (const type of ['http', 'sse'] as const) {
	test(
		type + ' sends configured headers and detects missing authentication',
		async () => {
			const received: Headers[] = [];
			const server = Bun.serve({
				hostname: '127.0.0.1',
				port: 0,
				fetch(req) {
					received.push(req.headers);
					return new Response('login required', { status: 401 });
				}
			});
			try {
				const transport = await createRemoteTransport('test-server', {
					type,
					scope: 'user',
					url: server.url.href,
					headers: {
						Authorization: 'Bearer test',
						'X-Name': 'static'
					},
					headersHelper: `node -e "console.log(JSON.stringify({'X-Name':process.env.CLAUDE_CODE_MCP_SERVER_NAME}))"`
				});
				try {
					await transport.start();
					await transport.send({
						jsonrpc: '2.0',
						id: 1,
						method: 'ping'
					});
					throw Error('expected 401');
				} catch (error) {
					expect(needsAuthentication(error)).toBe(true);
				} finally {
					await transport.close();
				}
				expect(received[0]?.get('Authorization')).toBe('Bearer test');
				expect(received[0]?.get('X-Name')).toBe('test-server');
			} finally {
				await server.stop(true);
			}
		}
	);
}

for (const type of ['ws', 'ws-ide'] as const) {
	test(
		type + ' handshake uses configured header and mcp subprotocol',
		async () => {
			let received: Headers | undefined;
			const server = Bun.serve({
				hostname: '127.0.0.1',
				port: 0,
				fetch(req, listener) {
					received = req.headers;
					if (
						!listener.upgrade(req, {
							headers: { 'Sec-WebSocket-Protocol': 'mcp' }
						})
					)
						return new Response(null, { status: 400 });
				},
				websocket: { message() {} }
			});
			try {
				const url = 'ws://127.0.0.1:' + server.port + '/mcp';
				const transport = await createRemoteTransport(
					'ide',
					type === 'ws-ide'
						? {
								type,
								scope: 'dynamic',
								url,
								ideName: 'demo',
								authToken: 'local'
							}
						: {
								type,
								scope: 'user',
								url,
								headers: { 'X-Key': 'local' }
							}
				);
				await transport.start();
				try {
					expect(received?.get('Sec-WebSocket-Protocol')).toBe('mcp');
					expect(
						received?.get(
							type === 'ws-ide'
								? 'X-Claude-Code-Ide-Authorization'
								: 'X-Key'
						)
					).toBe('local');
				} finally {
					await transport.close();
				}
			} finally {
				await server.stop(true);
			}
		}
	);
}

test('transport validation and credential isolation', async () => {
	expect(ensureTransport('ws')).toBe('ws');
	expect(() => ensureTransport('ftp')).toThrow();
	const config = { type: 'http' as const, url: 'https://example.com/mcp' };
	expect(getServerKey('a', config)).not.toBe(
		getServerKey('a', { ...config, oauth: { clientId: 'other' } })
	);
	await expect(
		createRemoteTransport('test', {
			...config,
			scope: 'user',
			headersHelper: 'node -e "console.log(42)"'
		})
	).rejects.toThrow('headersHelper');
});

test('denied MCP server prefixes do not hide similarly named servers', async () => {
	const { getDenyRuleForTool } =
		await import('../../../utils/permissions/permissions.js');
	const { getEmptyToolPermissionContext } = await import('../../../Tool.js');
	const context = {
		...getEmptyToolPermissionContext(),
		alwaysDenyRules: { session: ['mcp__demo__*', 'mcp__other'] }
	};
	expect(
		getDenyRuleForTool(context, { name: 'mcp__demo__echo' })
	).toBeTruthy();
	expect(
		getDenyRuleForTool(context, { name: 'mcp__other__resources' })
	).toBeTruthy();
	expect(
		getDenyRuleForTool(context, { name: 'mcp__demo2__echo' })
	).toBeNull();
});
