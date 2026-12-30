import { isWorkspaceTrusted } from '../../utils/workspaceTrust.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import type {
	Transport,
	FetchLike
} from '@modelcontextprotocol/sdk/shared/transport.js';
import { JSONRPCMessageSchema } from '@modelcontextprotocol/sdk/types.js';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod/v4';
import type { ScopedMcpServerConfig } from './types.js';
import { McpOAuthProvider } from './oauthProvider.js';

type Remote = Extract<ScopedMcpServerConfig, { url: string }>;
export function needsAuthentication(error: unknown) {
	return (
		error instanceof UnauthorizedError ||
		(error instanceof Error &&
			(('code' in error && error.code === 401) ||
				error.message === 'MCP authentication required'))
	);
}

async function getHeaders(name: string, config: Remote) {
	const headers = new Headers(
		'headers' in config ? config.headers : undefined
	);
	if (config.type === 'ws-ide' && config.authToken)
		headers.set('X-Claude-Code-Ide-Authorization', config.authToken);
	if ('headersHelper' in config && config.headersHelper) {
		if (config.scope === 'local' || config.scope === 'project') {
			if (!isWorkspaceTrusted())
				throw Error('headersHelper requires a trusted workspace');
		}
		let dynamic: Record<string, string>;
		try {
			const { stdout } = await promisify(exec)(config.headersHelper, {
				windowsHide: true,
				timeout: 10000,
				maxBuffer: 65536,
				env: {
					...process.env,
					CLAUDE_CODE_MCP_SERVER_NAME: name,
					CLAUDE_CODE_MCP_SERVER_URL: config.url
				}
			});
			dynamic = z
				.record(z.string(), z.string())
				.parse(JSON.parse(stdout));
		} catch {
			throw Error('MCP headersHelper failed or returned invalid headers');
		}
		for (const [key, value] of Object.entries(dynamic))
			headers.set(key, value);
	}
	return headers;
}

export async function createRemoteTransport(name: string, config: Remote) {
	const url = new URL(config.url);
	const headers = await getHeaders(name, config);
	if (config.type === 'ws' || config.type === 'ws-ide') {
		if (!['ws:', 'wss:'].includes(url.protocol))
			throw Error('Expected ws:// or wss:// URL');
		return new McpSocket(url, headers);
	}
	if (!['http:', 'https:'].includes(url.protocol))
		throw Error('Expected http:// or https:// URL');
	if (config.type === 'sse-ide') return new SSEClientTransport(url);
	return createHttpTransport(name, config, undefined, headers);
}
export async function createHttpTransport(
	name: string,
	config: Extract<Remote, { type: 'sse' | 'http' }>,
	interactive?: McpOAuthProvider,
	headers?: Headers
) {
	const url = new URL(config.url);
	headers ??= await getHeaders(name, config);
	if (interactive && headers.has('authorization')) {
		throw Error(
			'Remove the configured Authorization header before using OAuth.'
		);
	}
	const provider = interactive ?? new McpOAuthProvider(name, config);
	const authProvider =
		interactive ??
		(!headers.has('authorization') && provider.tokens()
			? provider
			: undefined);
	// The SDK reuses fetch for OAuth discovery. Keep server headers off those requests.
	const request: FetchLike = (input, init) => {
		const target = new URL(
			input instanceof Request ? input.url : String(input)
		);
		const outgoing = new Headers(init?.headers);
		const isSsePost =
			config.type === 'sse' &&
			init?.method === 'POST' &&
			typeof init.body === 'string' &&
			init.body.startsWith('{') &&
			JSON.parse(init.body).jsonrpc === '2.0';
		if (
			target.origin === url.origin &&
			(target.pathname === url.pathname || isSsePost)
		) {
			headers.forEach((value, key) => outgoing.set(key, value));
		}
		return fetch(input, { ...init, headers: outgoing, redirect: 'error' });
	};
	const options = { fetch: request, authProvider };
	return config.type === 'sse'
		? new SSEClientTransport(url, options)
		: new StreamableHTTPClientTransport(url, options);
}

// Bun supports handshake headers, including the IDE token, alongside subprotocols.
class McpSocket implements Transport {
	private socket?: WebSocket;
	onmessage?: Transport['onmessage'];
	onerror?: Transport['onerror'];
	onclose?: Transport['onclose'];
	constructor(
		private url: URL,
		private headers: Headers
	) {}
	start() {
		return new Promise<void>((resolve, reject) => {
			const socket = new WebSocket(this.url.href, {
				protocols: ['mcp'],
				headers: Object.fromEntries(this.headers)
			} as unknown as string[]);
			this.socket = socket;
			socket.onopen = () => resolve();
			socket.onmessage = event => {
				try {
					this.onmessage?.(
						JSONRPCMessageSchema.parse(
							JSON.parse(String(event.data))
						)
					);
				} catch {
					this.onerror?.(Error('Invalid MCP WebSocket message'));
				}
			};
			socket.onerror = () => {
				const error = Error('MCP WebSocket connection failed');
				this.onerror?.(error);
				reject(error);
			};
			socket.onclose = () => {
				reject(Error('WebSocket closed during handshake'));
				this.onclose?.();
			};
		});
	}
	async send(message: Parameters<Transport['send']>[0]) {
		if (this.socket?.readyState !== WebSocket.OPEN)
			throw Error('MCP WebSocket closed');
		this.socket.send(JSON.stringify(message));
	}
	async close() {
		this.socket?.close();
	}
}
