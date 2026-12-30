import { createServer } from 'node:http';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpOAuthProvider } from './oauthProvider.js';
import { createHttpTransport } from './transport.js';
import type { ScopedMcpServerConfig } from './types.js';
import { openBrowser } from '../../utils/browser.js';

export async function authorizeMcp(
	name: string,
	config: ScopedMcpServerConfig,
	signal: AbortSignal,
	open = openBrowser
) {
	if (config.type !== 'http' && config.type !== 'sse')
		throw Error('OAuth requires HTTP or SSE');
	const target = new URL(config.url);
	if (
		target.protocol !== 'https:' &&
		!(
			target.protocol === 'http:' &&
			['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
		)
	)
		throw Error('OAuth requires HTTPS or localhost');
	const timeout = AbortSignal.any([signal, AbortSignal.timeout(180000)]);
	timeout.throwIfAborted();
	const listener = createServer();
	const client = new Client({ name: 'Efrex OAuth', version: '1' });
	let authorization: URL | undefined;
	try {
		listener.listen(config.oauth?.callbackPort ?? 0, '127.0.0.1');
		await once(listener, 'listening', { signal: timeout });
		const address = listener.address();
		if (!address || typeof address === 'string')
			throw Error('No OAuth callback port');
		const callback = 'http://127.0.0.1:' + address.port + '/callback';
		const provider = new McpOAuthProvider(name, config, callback, url => {
			authorization = url;
		});
		const transport = await createHttpTransport(name, config, provider);
		const abort = () => {
			void transport.close().catch(() => {});
		};
		timeout.addEventListener('abort', abort, { once: true });
		try {
			try {
				await client.connect(transport, { timeout: 30000 });
			} catch (error) {
				if (!authorization) throw error;
			}
			if (!authorization)
				throw Error(
					'Server did not request OAuth. Check configured headers.'
				);
			const url: URL = authorization;
			if (
				url.protocol !== 'https:' &&
				!(
					url.protocol === 'http:' &&
					['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
				)
			)
				throw Error('Unsafe OAuth redirect');
			timeout.throwIfAborted();
			const code = await new Promise<string>((resolve, reject) => {
				timeout.addEventListener(
					'abort',
					() => reject(Error('Authorization cancelled or timed out')),
					{ once: true }
				);
				listener.on('request', (req, res) => {
					const params = URL.parse(req.url ?? '/', callback);
					if (
						!params ||
						params.origin !== new URL(callback).origin ||
						req.method !== 'GET' ||
						params.pathname !== '/callback' ||
						params.searchParams.get('state') !== provider.state()
					) {
						res.writeHead(400).end('Invalid callback');
						return;
					}
					const value = params.searchParams.get('code');
					if (!value || params.searchParams.has('error')) {
						res.writeHead(400).end('Authorization denied');
						reject(Error('Authorization denied'));
						return;
					}
					res.end('Return to Efrex to finish connecting.');
					resolve(value);
				});
				void open(url.href).then(ok => {
					if (!ok) reject(Error('Could not open authorization page'));
				}, reject);
			});
			timeout.throwIfAborted();
			await transport.finishAuth(code);
		} finally {
			timeout.removeEventListener('abort', abort);
		}
	} finally {
		listener.close();
		listener.closeAllConnections();
		await client.close().catch(() => {});
	}
}
