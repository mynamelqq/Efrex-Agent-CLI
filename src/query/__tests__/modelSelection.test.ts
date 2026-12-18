import { expect, test } from 'bun:test';
import { asSystemPrompt } from '../../prompt.js';
import { query, type QueryParams } from '../../query.js';
import { createAssistantMessage } from '../../utils/messages.js';

test('each request uses the model selected for that turn', async () => {
	const requested: string[] = [];
	for (const mainLoopModel of ['gpt-4o', 'gpt-5.4-mini']) {
		const toolUseContext = {
			options: {
				mainLoopModel,
				tools: [],
				thinkingConfig: { type: 'disabled' }
			},
			abortController: new AbortController(),
			getAppState: () => ({
				toolPermissionContext: { mode: 'default' },
				mcp: { tools: [], clients: [] }
			})
		} as unknown as QueryParams['toolUseContext'];
		const stream = query({
			messages: [],
			systemPrompt: asSystemPrompt([]),
			userContext: {},
			systemContext: {},
			querySource: 'repl_main_thread',
			toolUseContext,
			canUseTool: async () => {
				throw new Error('Unexpected tool call');
			},
			queryModelWithStreamingImpl: async function* ({ options }) {
				requested.push(options.model);
				yield createAssistantMessage({ content: 'OK' });
			}
		});
		for await (const _event of stream) {
			// Drain the query without making a network request.
		}
	}
	expect(requested).toEqual(['gpt-4o', 'gpt-5.4-mini']);
});
