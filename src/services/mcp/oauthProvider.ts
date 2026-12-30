import { OAuthMetadataSchema } from '@modelcontextprotocol/sdk/shared/auth.js';
import type {
	OAuthClientProvider,
	OAuthDiscoveryState
} from '@modelcontextprotocol/sdk/client/auth.js';
import type {
	OAuthTokens,
	OAuthClientInformationMixed
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { randomBytes } from 'node:crypto';
import { getSecureStorage } from '../../utils/secureStorage/index.js';
import { getServerKey } from './auth.js';
import type { McpHTTPServerConfig, McpSSEServerConfig } from './types.js';

export type OAuthConfig = McpHTTPServerConfig | McpSSEServerConfig;
type Credentials = {
	client?: OAuthClientInformationMixed;
	tokens?: OAuthTokens;
	redirectUrl?: string;
};

export class McpOAuthProvider implements OAuthClientProvider {
	private readonly key: string;
	private verifier?: string;
	private discovery?: OAuthDiscoveryState;
	async discoveryState() {
		if (this.discovery) return this.discovery;
		const url = this.config.oauth?.authServerMetadataUrl;
		if (!url) return undefined;
		if (new URL(url).protocol !== 'https:')
			throw Error('OAuth metadata requires HTTPS');
		const response = await fetch(url, {
			signal: AbortSignal.timeout(10000),
			redirect: 'error'
		});
		if (!response.ok) throw Error('Cannot load OAuth metadata');
		const metadata = OAuthMetadataSchema.parse(await response.json());
		for (const endpoint of [
			metadata.issuer,
			metadata.authorization_endpoint,
			metadata.token_endpoint,
			metadata.registration_endpoint
		]) {
			if (endpoint && new URL(endpoint).protocol !== 'https:')
				throw Error('OAuth endpoints require HTTPS');
		}
		return (this.discovery = {
			authorizationServerUrl: metadata.issuer,
			authorizationServerMetadata: metadata
		});
	}
	saveDiscoveryState(state: OAuthDiscoveryState) {
		this.discovery = state;
	}

	private readonly nonce = randomBytes(32).toString('hex');
	private storage = getSecureStorage();
	private client?: OAuthClientInformationMixed;
	readonly redirectUrl: string;

	constructor(
		name: string,
		private config: OAuthConfig,
		callback?: string,
		private redirect?: (url: URL) => void
	) {
		this.key = getServerKey(name, config);
		this.redirectUrl =
			callback ?? this.read().redirectUrl ?? 'http://127.0.0.1/callback';
	}
	private read(): Credentials {
		return this.storage.read()?.mcpOAuth?.[this.key] ?? {};
	}
	private write(value: Credentials) {
		const data = this.storage.read() ?? {};
		const mcpOAuth = { ...data.mcpOAuth };
		if (value.tokens || value.client) mcpOAuth[this.key] = value;
		else delete mcpOAuth[this.key];
		if (!this.storage.update({ ...data, mcpOAuth }).success)
			throw Error('Cannot save MCP credentials');
	}
	state() {
		return this.nonce;
	}
	get clientMetadata() {
		return {
			client_name: 'Efrex MCP',
			redirect_uris: [this.redirectUrl],
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none'
		};
	}
	clientInformation() {
		const client_id = this.config.oauth?.clientId;
		if (client_id) {
			const secret =
				this.storage.read()?.mcpOAuthClientConfig?.[this.key]
					?.clientSecret;
			return { client_id, ...(secret ? { client_secret: secret } : {}) };
		}
		const saved = this.read();
		return (
			this.client ??
			(saved.redirectUrl === this.redirectUrl ? saved.client : undefined)
		);
	}
	saveClientInformation(client: OAuthClientInformationMixed) {
		this.client = client;
	}
	tokens() {
		return this.redirect ? undefined : this.read().tokens;
	}
	saveTokens(tokens: OAuthTokens) {
		const previous = this.read();
		this.write({
			client:
				this.client ??
				(this.config.oauth?.clientId ? undefined : previous.client),
			redirectUrl: this.redirectUrl,
			tokens: {
				...(!this.redirect && previous.tokens?.refresh_token
					? { refresh_token: previous.tokens.refresh_token }
					: {}),
				...tokens
			}
		});
	}
	saveCodeVerifier(value: string) {
		this.verifier = value;
	}
	codeVerifier() {
		if (!this.verifier) throw Error('Missing OAuth verifier');
		return this.verifier;
	}
	redirectToAuthorization(url: URL) {
		if (!this.redirect) throw new Error('MCP authentication required');
		this.redirect(url);
	}
	invalidateCredentials(
		scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'
	) {
		if (scope === 'verifier' || scope === 'all') this.verifier = undefined;
		if (scope === 'client' || scope === 'all') this.client = undefined;
		if (scope === 'discovery' || scope === 'all')
			this.discovery = undefined;
		if (scope === 'discovery' || scope === 'verifier') return;
		const saved = this.read();
		if (scope === 'all' || scope === 'client') delete saved.client;
		if (scope === 'all' || scope === 'tokens') delete saved.tokens;
		this.write(saved);
	}
}
