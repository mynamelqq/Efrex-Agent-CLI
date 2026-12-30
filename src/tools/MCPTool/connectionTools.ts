import { persistBinaryContent } from '../../utils/mcpOutputStorage.js';
import { needsAuthentication } from '../../services/mcp/transport.js';
import { z } from 'zod/v4';
import { buildTool, type Tool, type ToolUseContext } from '../../Tool.js';
import { buildMcpToolName } from 'packages/mcp-client/src';
import { authorizeMcp } from '../../services/mcp/authorize.js';
import type {
	ConnectedMCPServer,
	MCPServerConnection,
	NeedsAuthMCPServer
} from '../../services/mcp/types.js';
import { getDenyRuleForTool } from '../../utils/permissions/permissions.js';

function available(context: ToolUseContext, server?: string) {
	const state = context.getAppState();
	const clients = state.mcp.clients.filter(
		(c): c is ConnectedMCPServer =>
			c.type === 'connected' &&
			!!c.capabilities.resources &&
			(!server || c.name === server) &&
			!getDenyRuleForTool(state.toolPermissionContext, {
				name: buildMcpToolName(c.name, 'resources')
			})
	);
	if (server && !clients.length)
		throw Error('No available MCP resources for ' + server);
	return clients;
}

const common = {
	maxResultSizeChars: 100000,
	mapToolResultToToolResultBlockParam(data: unknown, id: string) {
		return {
			type: 'tool_result' as const,
			tool_use_id: id,
			content: JSON.stringify(data)
		};
	}
};

export const ListMcpResourcesTool = buildTool({
	...common,
	name: 'ListMcpResourcesTool',
	inputSchema: z.strictObject({ server: z.string().min(1).optional() }),
	async description() {
		return 'List resources from connected MCP servers, optionally filtered by server. Use the returned server and URI with ReadMcpResourceTool.';
	},
	isConcurrencySafe: () => true,
	isReadOnly: () => true,
	async call({ server }: { server?: string }, context) {
		const { ensureConnectedClient, fetchResourcesForClient } =
			await import('../../services/mcp/client.js');
		const pages = await Promise.all(
			available(context, server).map(async c => {
				try {
					return await fetchResourcesForClient(
						await ensureConnectedClient(c)
					);
				} catch (error) {
					if (server) throw error;
					return [];
				}
			})
		);
		return { data: pages.flat() };
	}
});

export const ReadMcpResourceTool = buildTool({
	...common,
	name: 'ReadMcpResourceTool',
	inputSchema: z.strictObject({
		server: z.string().min(1),
		uri: z.string().min(1)
	}),
	async description() {
		return 'Read a resource through its MCP server using the exact URI from ListMcpResourcesTool.';
	},
	isConcurrencySafe: () => true,
	isReadOnly: () => true,
	async checkPermissions({ server, uri }: { server: string; uri: string }) {
		return {
			behavior: 'passthrough' as const,
			message: 'Read MCP resource ' + uri + ' from ' + server + '?'
		};
	},
	async call({ server, uri }: { server: string; uri: string }, context) {
		const [connection] = available(context, server);
		if (!connection) throw Error('MCP server disconnected');
		try {
			const { ensureConnectedClient } =
				await import('../../services/mcp/client.js');
			const fresh = await ensureConnectedClient(connection);
			const response = await fresh.client.readResource(
				{ uri },
				{ signal: context.abortController.signal }
			);
			const contents = await Promise.all(
				response.contents.map(async entry => {
					const { uri, mimeType } = entry;
					if ('text' in entry)
						return { uri, mimeType, text: entry.text };
					const result = await persistBinaryContent(
						Buffer.from(entry.blob, 'base64'),
						mimeType,
						'mcp-resource-' + crypto.randomUUID()
					);
					return 'error' in result
						? {
								uri,
								mimeType,
								text:
									'Cannot save binary resource: ' +
									result.error
							}
						: { uri, mimeType, blobSavedTo: result.filepath };
				})
			);
			return { data: { contents } };
		} catch (error) {
			if (needsAuthentication(error)) connection.onAuthRequired?.();
			throw error;
		}
	}
});

export const resourceTools: Tool[] = [
	ListMcpResourcesTool,
	ReadMcpResourceTool
];

export function createMcpAuthTool(
	server: NeedsAuthMCPServer,
	reconnect: () => Promise<MCPServerConnection>
): Tool {
	const name = server.name;
	return buildTool({
		...common,
		name: buildMcpToolName(name, 'authenticate'),
		isMcp: true,
		mcpInfo: { serverName: name, toolName: 'authenticate' },
		inputSchema: z.strictObject({}),
		async description() {
			return (
				'Request browser authorization for ' +
				name +
				' and reconnect. Only use when the user asks to sign in.'
			);
		},
		requiresUserInteraction: () => true,
		async checkPermissions() {
			return {
				behavior: 'ask' as const,
				message: 'Open browser to authorize ' + name + '?'
			};
		},
		async call(_, context) {
			await authorizeMcp(
				name,
				server.config,
				context.abortController.signal
			);
			const client = await reconnect();
			return { data: { server: name, status: client.type } };
		}
	});
}
