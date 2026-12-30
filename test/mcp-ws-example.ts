// Run with Bun. Use --check to exercise the server on an ephemeral port.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { WebSocketClientTransport } from '@modelcontextprotocol/sdk/client/websocket.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { JSONRPCMessageSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod/v4';
import assert from 'node:assert/strict';

const check = Bun.argv.includes('--check');
const server = Bun.serve<{ transport?: Transport }>({
	hostname: '127.0.0.1',
	port: check ? 0 : 3102,
	fetch(req, listener) {
		if (
			new URL(req.url).pathname !== '/mcp' ||
			req.headers.has('origin') ||
			req.headers.get('sec-websocket-protocol') !== 'mcp'
		) {
			return new Response('Expected an MCP CLI client', { status: 403 });
		}

		if (
			listener.upgrade(req, {
				data: {},
				headers: { 'Sec-WebSocket-Protocol': 'mcp' }
			})
		)
			return;
		return new Response('WebSocket required', { status: 400 });
	},
	websocket: {
		async open(ws) {
			const mcp = new McpServer({ name: 'local-ws', version: '1.0.0' });
			mcp.registerTool(
				'echo',
				{
					inputSchema: { text: z.string() }
				},
				({ text }) => ({ content: [{ type: 'text', text }] })
			);
			const transport: Transport = {
				async start() {},
				async send(message) {
					ws.send(JSON.stringify(message));
				},
				async close() {
					ws.close();
				}
			};
			ws.data.transport = transport;
			await mcp.connect(transport);
		},
		message(ws, raw) {
			try {
				const message = JSONRPCMessageSchema.parse(
					JSON.parse(String(raw))
				);
				ws.data.transport?.onmessage?.(message);
			} catch {
				ws.close(1007, 'Expected MCP JSON-RPC');
			}
		},
		close(ws) {
			ws.data.transport?.onclose?.();
		}
	}
});

const url = new URL(`ws://127.0.0.1:${server.port}/mcp`);
console.log(url.href);
if (check) {
	const client = new Client({ name: 'ws-check', version: '1.0.0' });
	try {
		await client.connect(new WebSocketClientTransport(url));
		assert.equal((await client.listTools()).tools[0]?.name, 'echo');
		const result = await client.callTool({
			name: 'echo',
			arguments: { text: '你好 MCP' }
		});
		assert.deepEqual(result.content, [{ type: 'text', text: '你好 MCP' }]);
		console.log('PASS initialize, tools/list, tools/call');
	} finally {
		await client.close();
		await server.stop(true);
	}
}
