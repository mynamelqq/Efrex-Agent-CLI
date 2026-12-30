import { isWorkspaceTrusted } from '../../utils/workspaceTrust.js';
import { Command } from '@commander-js/extra-typings';
import { registerMcpAddCommand } from './addCommands.js';
import {
	getAllMcpConfigs,
	isMcpServerDisabled
} from '../../services/mcp/config.js';
import { authorizeMcp } from '../../services/mcp/authorize.js';
import { McpOAuthProvider } from '../../services/mcp/oauthProvider.js';
import {
	clearServerCache,
	reconnectMcpServerImpl
} from '../../services/mcp/client.js';
import { cliError } from '../../cli/exit.js';

async function lookup(name: string) {
	const { servers } = await getAllMcpConfigs();
	if (!Object.hasOwn(servers, name)) cliError('Unknown MCP server: ' + name);
	const config = servers[name]!;
	if (config.scope === 'project' && !isWorkspaceTrusted()) {
		cliError(
			'Open this workspace in Efrex to confirm trust before using project servers.'
		);
	}
	return config;
}

export async function runMcpCommand(args: string[]) {
	const mcp = new Command().name('efrex mcp');
	registerMcpAddCommand(mcp);
	mcp.command('list')
		.description('List MCP configurations without connecting')
		.action(async () => {
			const { servers } = await getAllMcpConfigs();
			for (const [name, config] of Object.entries(servers)) {
				console.log(
					[
						name,
						config.type ?? 'stdio',
						config.scope,
						isMcpServerDisabled(name) ? 'disabled' : 'enabled'
					].join('\t')
				);
			}
		});
	mcp.command('check <name>')
		.description('Connect and list available tools, resources and prompts')
		.action(async name => {
			const config = await lookup(name);
			if (isMcpServerDisabled(name))
				cliError('Server is disabled. Enable it in /mcp first.');
			try {
				const result = await reconnectMcpServerImpl(name, config);
				const { client, tools, resources, commands } = result;
				if (client.type !== 'connected') {
					console.error(
						client.type === 'needs-auth'
							? 'Authentication required. Run efrex mcp auth ' +
									name
							: client.type === 'failed'
								? client.error
								: client.type
					);
					process.exitCode = 1;
					return;
				}
				console.log(name, 'connected');
				for (const tool of tools) console.log('Tool', tool.name);
				for (const resource of resources ?? [])
					console.log('Resource', resource.name);
				for (const command of commands)
					console.log('Prompt', command.name);
			} finally {
				await clearServerCache(name, config);
			}
		});
	mcp.command('auth <name>')
		.description('Sign in to an HTTP or SSE server in the browser')
		.action(async name => {
			const config = await lookup(name);
			if (isMcpServerDisabled(name)) cliError('Server is disabled');
			const controller = new AbortController();
			const cancel = () => controller.abort();
			process.once('SIGINT', cancel);
			try {
				await authorizeMcp(name, config, controller.signal);
				console.log('Authorized', name);
			} finally {
				process.off('SIGINT', cancel);
			}
		});
	mcp.command('logout <name>')
		.description('Clear saved OAuth tokens for this server')
		.action(async name => {
			const config = await lookup(name);
			if (config.type !== 'http' && config.type !== 'sse')
				cliError('OAuth requires HTTP or SSE');
			new McpOAuthProvider(name, config).invalidateCredentials('all');
			console.log('Cleared OAuth login for', name);
		});
	try {
		await mcp.parseAsync(args, { from: 'user' });
	} catch (error) {
		cliError(error instanceof Error ? error.message : 'MCP command failed');
	}
}
