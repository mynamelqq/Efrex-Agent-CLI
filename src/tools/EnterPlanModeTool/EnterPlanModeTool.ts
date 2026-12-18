import { z } from 'zod/v4';
import type { Tool } from 'src/Tool.js';
import { buildTool, type ToolDef } from 'src/Tool.js';
import { lazySchema } from 'src/utils/lazySchema.js';
import { ENTER_PLAN_MODE_TOOL_NAME } from './constants.js';
import { getEnterPlanModeToolPrompt } from './prompt.js';
import {
	renderToolResultMessage,
	renderToolUseMessage,
	renderToolUseRejectedMessage
} from './UI.js';
import { applyPermissionUpdate } from 'src/utils/permissions/permissions.js';
const inputSchema = lazySchema(() =>
	z.strictObject({
		// No parameters needed
	})
);
type InputSchema = ReturnType<typeof inputSchema>;

const outputSchema = lazySchema(() =>
	z.object({
		message: z.string().describe('Confirmation that plan mode was entered')
	})
);
type OutputSchema = ReturnType<typeof outputSchema>;
export type Output = z.infer<OutputSchema>;
export const EnterPlanModeTool: Tool<InputSchema, Output> = buildTool({
	name: ENTER_PLAN_MODE_TOOL_NAME,
	searchHint: 'switch to plan mode to design an approach before coding',
	maxResultSizeChars: 100_000,
	async description() {
		return 'Requests permission to enter plan mode for complex tasks requiring exploration and design';
	},
	async prompt() {
		return getEnterPlanModeToolPrompt();
	},
	get inputSchema(): InputSchema {
		return inputSchema();
	},
	get outputSchema(): OutputSchema {
		return outputSchema();
	},
	userFacingName() {
		return '';
	},
	shouldDefer: true,
	isEnabled() {
		return true;
	},
	requiresUserInteraction() {
		return true;
	},
	async validateInput(_, context) {
		if (
			context.agentId ||
			context.getAppState().toolPermissionContext.mode === 'plan'
		) {
			return {
				result: false,
				message:
					'Plan mode is already active or unavailable to subagents.',
				errorCode: 1
			};
		}
		return { result: true };
	},
	async checkPermissions(input) {
		return {
			behavior: 'ask',
			message: 'Enter plan mode?',
			updatedInput: input
		};
	},
	isConcurrencySafe() {
		return false;
	},
	isReadOnly() {
		return true;
	},
	renderToolUseMessage,
	renderToolResultMessage,
	renderToolUseRejectedMessage,
	async call(_input, context) {
		if (context.agentId) {
			throw new Error(
				'EnterPlanMode tool cannot be used in agent contexts'
			);
		}

		context.setAppState(prev => ({
			...prev,
			toolPermissionContext: applyPermissionUpdate(
				prev.toolPermissionContext,
				{ type: 'setMode', mode: 'plan', destination: 'session' }
			)
		}));

		return {
			data: {
				message:
					'Entered plan mode. You should now focus on exploring the codebase and designing an implementation approach.'
			}
		};
	},
	mapToolResultToToolResultBlockParam({ message }, toolUseID) {
		const instructions = `${message}
In plan mode, you should:
1. Thoroughly explore the codebase to understand existing patterns
2. Identify similar features and architectural approaches
3. Consider multiple approaches and their trade-offs
4. Use AskUserQuestion if you need to clarify the approach
5. Design a concrete implementation strategy
6. When ready, use ExitPlanMode to present your plan for approval

Only write or edit the designated plan file. Do not implement changes until approved.`;

		return {
			type: 'tool_result',
			content: instructions,
			tool_use_id: toolUseID
		};
	}
} satisfies ToolDef<InputSchema, Output>);
