import { z } from 'zod/v4';
import { buildTool, type Tool, type ToolDef } from 'src/Tool.js';
import { lazySchema } from 'src/utils/lazySchema.js';
import { getPlan, getPlanFilePath } from 'src/utils/plans.js';
import { transitionPermissionMode } from 'src/utils/permissions/permissionSetup.js';
import { EXIT_PLAN_MODE_V2_TOOL_NAME } from './constants.js';
import { EXIT_PLAN_MODE_V2_TOOL_PROMPT } from './prompt.js';

import {
	renderToolResultMessage,
	renderToolUseMessage,
	renderToolUseRejectedMessage
} from './UI.js';

/**
 * Schema for prompt-based permission requests.
 * Used by Claude to request semantic permissions when exiting plan mode.
 */
const allowedPromptSchema = lazySchema(() =>
	z.object({
		tool: z.enum(['Bash']).describe('The tool this prompt applies to'),
		prompt: z
			.string()
			.describe(
				'Semantic description of the action, e.g. "run tests", "install dependencies"'
			)
	})
);

export type AllowedPrompt = z.infer<ReturnType<typeof allowedPromptSchema>>;

// Strip model-supplied review fields. Only the dialog adds them after parsing.
const inputSchema = lazySchema(() =>
	z.object({
		allowedPrompts: z
			.array(allowedPromptSchema())
			.optional()
			.describe(
				'Prompt-based permissions needed to implement the plan. These describe categories of actions rather than specific commands.'
			)
	})
);
type InputSchema = ReturnType<typeof inputSchema>;

/**
 * SDK-facing input schema - includes fields injected by normalizeToolInput.
 * The internal inputSchema doesn't have these fields because plan is read from disk,
 * but the SDK/hooks see the normalized version with plan and file path included.
 */
export const _sdkInputSchema = lazySchema(() =>
	inputSchema().extend({
		plan: z
			.string()
			.optional()
			.describe(
				'The plan content (injected by normalizeToolInput from disk)'
			),
		planFilePath: z
			.string()
			.optional()
			.describe('The plan file path (injected by normalizeToolInput)')
	})
);

export const outputSchema = lazySchema(() =>
	z.object({
		plan: z
			.string()
			.nullable()
			.describe('The plan that was presented to the user'),
		isAgent: z.boolean(),
		filePath: z
			.string()
			.optional()
			.describe('The file path where the plan was saved'),
		hasTaskTool: z
			.boolean()
			.optional()
			.describe(
				'Whether the Agent tool is available in the current context'
			),
		planWasEdited: z
			.boolean()
			.optional()
			.describe(
				'True when the user edited the plan (CCR web UI or Ctrl+G); determines whether the plan is echoed back in tool_result'
			),
		awaitingLeaderApproval: z
			.boolean()
			.optional()
			.describe(
				'When true, the teammate has sent a plan approval request to the team leader'
			),
		requestId: z
			.string()
			.optional()
			.describe('Unique identifier for the plan approval request')
	})
);
type OutputSchema = ReturnType<typeof outputSchema>;

export type Output = z.infer<OutputSchema>;

export const ExitPlanModeV2Tool: Tool<InputSchema, Output> = buildTool({
	name: EXIT_PLAN_MODE_V2_TOOL_NAME,
	searchHint: 'present plan for approval and start coding (plan mode only)',
	maxResultSizeChars: 100_000,
	async description() {
		return 'Prompts the user to exit plan mode and start coding';
	},
	async prompt() {
		return EXIT_PLAN_MODE_V2_TOOL_PROMPT;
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
	isConcurrencySafe() {
		return false;
	},
	isReadOnly() {
		return false;
	},
	requiresUserInteraction() {
		// For non-teammates, require user confirmation to exit plan mode
		return true;
	},
	async validateInput(_input, { getAppState, options }) {
		// The deferred-tool list announces this tool regardless of mode, so the
		// model can call it after plan approval (fresh delta on compact/clear).
		// Reject before checkPermissions to avoid showing the approval dialog.
		const mode = getAppState().toolPermissionContext.mode;
		if (mode !== 'plan') {
			return {
				result: false,
				message:
					'You are not in plan mode. This tool is only for exiting plan mode after writing a plan. If your plan was already approved, continue with implementation.',
				errorCode: 1
			};
		}
		return { result: true };
	},
	async checkPermissions(input, context) {
		// For non-teammates, require user confirmation to exit plan mode
		return {
			behavior: 'ask' as const,
			message: 'Exit plan mode?',
			updatedInput: input
		};
	},
	renderToolUseMessage,
	renderToolResultMessage,
	renderToolUseRejectedMessage,
	async call(input: Record<string, unknown>, context) {
		const isAgent = !!context.agentId;

		const filePath = getPlanFilePath(context.agentId);
		const plan = getPlan(context.agentId);
		// Only the permission dialog supplies the reviewed snapshot.
		if (input.plan !== plan || input.planFilePath !== filePath) {
			throw new Error(
				'The plan changed during review. Request approval again.'
			);
		}
		context.setAppState(prev => {
			const current = prev.toolPermissionContext;
			if (current.mode !== 'plan') return prev;
			if (
				input.approvalMode === 'bypassPermissions' &&
				(!current.isBypassPermissionsModeAvailable || isAgent || !plan?.trim())
			) {
				throw new Error('Session trust is unavailable. Review the plan again.');
			}
			const mode =
				input.approvalMode === 'bypassPermissions' ||
				input.approvalMode === 'acceptEdits' ||
				input.approvalMode === 'default'
					? input.approvalMode
					: current.prePlanMode === 'acceptEdits'
						? 'acceptEdits'
						: 'default';
			return {
				...prev,
				toolPermissionContext: {
					...transitionPermissionMode('plan', mode, current),
					mode
				}
			};
		});
		return { data: { plan, isAgent, filePath } };
	},
	mapToolResultToToolResultBlockParam(
		{
			isAgent,
			plan,
			filePath,
			hasTaskTool,
			planWasEdited,
			awaitingLeaderApproval,
			requestId
		},
		toolUseID
	) {
		// Handle teammate awaiting leader approval
		if (awaitingLeaderApproval) {
			return {
				type: 'tool_result',
				content: `Your plan has been submitted to the team lead for approval.

Plan file: ${filePath}

**What happens next:**
1. Wait for the team lead to review your plan
2. You will receive a message in your inbox with approval/rejection
3. If approved, you can proceed with implementation
4. If rejected, refine your plan based on the feedback

**Important:** Do NOT proceed until you receive approval. Check your inbox for response.

Request ID: ${requestId}`,
				tool_use_id: toolUseID
			};
		}

		if (isAgent) {
			return {
				type: 'tool_result',
				content:
					'User has approved the plan. There is nothing else needed from you now. Please respond with "ok"',
				tool_use_id: toolUseID
			};
		}

		// Handle empty plan
		if (!plan || plan.trim() === '') {
			return {
				type: 'tool_result',
				content:
					'User has approved exiting plan mode. You can now proceed.',
				tool_use_id: toolUseID
			};
		}

		// Always include the plan — extractApprovedPlan() in the Ultraplan CCR
		// flow parses the tool_result to retrieve the plan text for the local CLI.
		// Label edited plans so the model knows the user changed something.
		const planLabel = planWasEdited
			? 'Approved Plan (edited by user)'
			: 'Approved Plan';

		return {
			type: 'tool_result',
			content: `User has approved your plan. You can now start coding. Start with updating your todo list if applicable

Your plan has been saved to: ${filePath}
You can refer back to it if needed during implementation.

## ${planLabel}:
${plan}`,
			tool_use_id: toolUseID
		};
	}
} satisfies ToolDef<InputSchema, Output>);
