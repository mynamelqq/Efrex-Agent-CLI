import { PlanModePermissionRequest } from './PlanModePermissionRequest.js';
import type { AnyObject, Tool, ToolUseContext } from '../../Tool.js';
import type { AssistantMessage } from 'src/package/message.js';
import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/messages.mjs';
import type { z } from 'zod/v4';
import type {
	PermissionDecision,
	PermissionUpdate
} from 'src/types/permissions.js';
import * as React from 'react';
import { ASK_USER_QUESTION_TOOL_NAME } from 'src/tools/AskUserQuestionTool/prompt.js';
import { basename } from 'path';
import { Box, Text, useInput, useWindowSize } from '../../ink.js';
import type { Color } from '../../ink/styles.js';
import { UI_COLORS, fitDisplayWidth, horizontalRule } from '../../utils/uiTheme.js';

import { stringWidth } from '../../ink/stringWidth.js';
import { getCwd } from 'src/utils/cwd.js';
import { FileToolPermissionPreview } from './FileToolPermissionPreview.js';
import { getDisplayPath } from 'src/utils/file.js';
import { BashPermissionRequest } from './BashPermissionRequest.js';
import { PowerShellPermissionRequest } from './PowerShellPermissionRequest.js';
import { AskUserQuestionPermissionRequest } from './AskUserQuestionPermissionRequest/AskUserQuestionPermissionRequest.js';

export type PermissionRequestProps<Input extends AnyObject = AnyObject> = {
	toolUseConfirm: ToolUseConfirm<Input>;
	toolUseContext: ToolUseContext;
	onDone(): void;
	onReject(): void;
	onTrustSession?(toolUseID: string): void;
	verbose: boolean;
	workerBadge?: unknown;
	currentMessageCount?: number;
	toolResultReady?: boolean;
	planResultReady?: boolean;
};

export type ToolUseConfirm<Input extends AnyObject = AnyObject> = {
	assistantMessage: AssistantMessage;
	tool: Tool<Input>;
	description: string;
	input: z.infer<Input>;
	toolUseContext: ToolUseContext;
	toolUseID: string;
	permissionResult: PermissionDecision;
	permissionPromptStartTimeMs: number;
	/**
	 * Called when user interacts with the permission dialog (e.g., arrow keys, tab, typing).
	 * This prevents async auto-approval mechanisms (like the bash classifier) from
	 * dismissing the dialog while the user is actively engaging with it.
	 */
	classifierCheckInProgress?: boolean;
	classifierAutoApproved?: boolean;
	classifierMatchedRule?: string;
	onUserInteraction(): void;
	onAbort(): void;
	onDismissCheckmark?(): void;
	onAllow(
		updatedInput: z.infer<Input>,
		permissionUpdates: PermissionUpdate[],
		feedback?: string,
		contentBlocks?: ContentBlockParam[]
	): void;
	onReject(feedback?: string, contentBlocks?: ContentBlockParam[]): void;
	recheckPermission(): Promise<void>;
};

type PermissionColor = Color;

type ToolPresentation = {
	toolLabel: string;
	title: string;
	intent: string;
	question?: string;
	primaryLabel: string;
	primary: string;
	working: string;
	risk?: string;
	accent: PermissionColor;
	isDangerous: boolean;
};

type PermissionOption = {
	key: string;
	hotkey: string;
	label: string;
	color: PermissionColor;
	action: () => void;
	help?: string;
};

function isFileMutationToolName(toolName: string): boolean {
	return toolName === 'Edit' || toolName === 'Write';
}

function stringifyPermissionInput(input: unknown): string {
	if (typeof input === 'string') {
		return input;
	}

	try {
		return JSON.stringify(input);
	} catch {
		return String(input);
	}
}

function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object'
		? (value as Record<string, unknown>)
		: {};
}

function formatInputLabel(key: string): string {
	const normalized = key === 'includeDomains' ? 'domains' : key;
	return normalized
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/_/g, ' ')
		.toLowerCase();
}

function formatInputValue(value: unknown): string {
	if (Array.isArray(value)) {
		return value.map(item => String(item)).join(', ');
	}

	if (value && typeof value === 'object') {
		return stringifyPermissionInput(value);
	}

	return String(value);
}

function getCompactInputLines(input: unknown, maxLines = 3): string[] {
	const entries = Object.entries(asRecord(input));
	if (entries.length === 0) {
		return [stringifyPermissionInput(input)];
	}

	const visibleEntries = entries.slice(0, maxLines);
	const lines = visibleEntries.map(
		([key, value]) => `${formatInputLabel(key)}: ${formatInputValue(value)}`
	);

	if (entries.length > maxLines) {
		lines[maxLines - 1] += ` · +${entries.length - maxLines} more`;
	}

	return lines;
}

function getMcpToolIdentity(tool: Tool): {
	toolName: string;
	serverName?: string;
} {
	if (tool.mcpInfo) {
		return {
			toolName: tool.mcpInfo.toolName,
			serverName: tool.mcpInfo.serverName
		};
	}

	const parts = tool.name.split('__').filter(Boolean);
	if (parts[0]?.toLowerCase() === 'mcp' && parts.length >= 3) {
		return {
			serverName: parts[1],
			toolName: parts.slice(2).join('__')
		};
	}

	return { toolName: tool.name };
}

function fitDisplay(text: string, width: number): string {
	return fitDisplayWidth(text, width);
}

function isDangerousCommand(command: string): boolean {
	return /\brm\s+(-[^\s]*r[^\s]*f|-[^\s]*f[^\s]*r)\b|\b(del|erase)\b|\brmdir\b|\bgit\s+reset\s+--hard\b/i.test(
		command
	);
}

function getWorkingDirectory(): string {
	try {
		return getCwd();
	} catch {
		return process.cwd();
	}
}

function getShellLabel(): string {
	return process.platform === 'win32' ? 'PowerShell command' : 'shell command';
}

function wrapDisplay(text: string, width: number): string[] {
	const safeWidth = Math.max(1, width);
	const result: string[] = [];

	for (const logicalLine of text.split('\n')) {
		if (logicalLine.length === 0) {
			result.push('');
			continue;
		}

		let current = '';
		for (const char of Array.from(logicalLine)) {
			const next = current + char;
			if (stringWidth(next) > safeWidth) {
				result.push(current);
				current = char;
			} else {
				current = next;
			}
		}
		result.push(current);
	}

	return result;
}

function getNaturalRisk(
	toolName: string,
	description: string,
	record: Record<string, unknown>,
	working: string
): string {
	const command = String(record.command ?? '');

	if (toolName === 'Bash') {
		if (isDangerousCommand(command)) {
			return 'Deletes files or changes state in a way that may be hard to undo.';
		}
		if (/\bGet-ChildItem\b/i.test(command)) {
			return `Reads the list of files and folders in ${working}.`;
		}
		return 'Runs a shell command in the current workspace.';
	}

	if (toolName === 'Edit' || toolName === 'Write') {
		return 'Modifies files in the current workspace.';
	}

	if (toolName === 'Read' || toolName === 'glob' || toolName === 'Grep') {
		return 'Reads or searches files in the current workspace.';
	}

	if (toolName === 'WebFetch') {
		return 'Allows network access to fetch a remote URL.';
	}

	if (toolName === 'WebSearch') {
		return 'Allows a web search for this request.';
	}

	return description || 'Allows this tool call to continue.';
}

type PermissionInputKey = {
	wheelUp?: boolean;
	wheelDown?: boolean;
	pageUp?: boolean;
	pageDown?: boolean;
	home?: boolean;
	end?: boolean;
	ctrl?: boolean;
};

function isScrollNavigationKey(input: string, key: PermissionInputKey): boolean {
	return (
		!!key.wheelUp ||
		!!key.wheelDown ||
		!!key.pageUp ||
		!!key.pageDown ||
		!!key.home ||
		!!key.end ||
		!!(key.ctrl && ['b', 'f', 'u', 'd'].includes(input))
	);
}

function getToolPresentation(
	toolName: string,
	input: unknown,
	description: string
): ToolPresentation {
	const record = asRecord(input);
	const command = String(record.command ?? '');
	const path = String(
		record.file_path ?? record.path ?? record.pattern ?? record.url ?? ''
	);
	const query = String(record.query ?? record.pattern ?? '');
	const working = getWorkingDirectory();

	if (toolName === 'Bash') {
		const dangerous = isDangerousCommand(command);
		const shellName = process.platform === 'win32' ? 'PowerShell' : 'Shell';
		return {
			toolLabel: 'Bash',
			title: 'Permission required',
			intent: `${shellName} command`,
			primaryLabel: 'Command',
			primary: command || stringifyPermissionInput(input),
			working,
			risk: getNaturalRisk(toolName, description, record, working),
			accent: 'ansi:yellow',
			isDangerous: dangerous
		};
	}

	if (toolName === 'Edit' || toolName === 'Write') {
		const displayPath = path ? getDisplayPath(path) : stringifyPermissionInput(input);
		const fileName = path ? basename(path) : 'this file';
		return {
			toolLabel: toolName,
			title: toolName === 'Write' ? 'Write file' : 'Edit file',
			intent:
				toolName === 'Write'
					? 'Review the file change before continuing'
					: 'Review the proposed edit before continuing',
			question:
				toolName === 'Write'
					? `Do you want to write to ${fileName}?`
					: `Do you want to make this edit to ${fileName}?`,
			primaryLabel: 'File',
			primary: displayPath,
			working,
			risk: getNaturalRisk(toolName, description, record, working),
			accent: 'ansi:yellow',
			isDangerous: false
		};
	}
	if (toolName === 'Read' || toolName === 'glob' || toolName === 'Grep') {
		return {
			toolLabel: toolName === 'glob' ? 'Glob' : toolName,
			title: 'Inspect files',
			intent: 'Inspect files',
			primaryLabel: toolName === 'Grep' ? 'Pattern' : 'Path',
			primary: path || stringifyPermissionInput(input),
			working,
			risk: getNaturalRisk(toolName, description, record, working),
			accent: 'ansi:yellow',
			isDangerous: false
		};
	}

	if (toolName === 'WebFetch') {
		return {
			toolLabel: 'WebFetch',
			title: 'Fetch URL',
			intent: 'Fetch URL',
			primaryLabel: 'URL',
			primary: path || stringifyPermissionInput(input),
			working,
			risk: getNaturalRisk(toolName, description, record, working),
			accent: 'ansi:yellow',
			isDangerous: false
		};
	}

	if (toolName === 'WebSearch') {
		return {
			toolLabel: 'WebSearch',
			title: 'Search the web',
			intent: 'Search the web',
			primaryLabel: 'Query',
			primary: query || stringifyPermissionInput(input),
			working,
			risk: getNaturalRisk(toolName, description, record, working),
			accent: 'ansi:yellow',
			isDangerous: false
		};
	}

	return {
		toolLabel: toolName,
		title: `Use ${toolName}`,
		intent: `Use ${toolName}`,
		primaryLabel: 'Input',
		primary: stringifyPermissionInput(input),
		working,
		risk: getNaturalRisk(toolName, description, record, working),
		accent: 'ansi:yellow',
		isDangerous: false
	};
}

type FileMutationPermissionPanelProps = {
	toolUseConfirm: ToolUseConfirm;
	selectedIndex?: number;
	options?: PermissionOption[];
	statusText?: string;
	maxPreviewLines?: number | null;
};

export function FileMutationPermissionPanel({
	toolUseConfirm,
	selectedIndex,
	options,
	statusText,
	maxPreviewLines = null
}: FileMutationPermissionPanelProps): React.ReactNode {
	const { columns } = useWindowSize();
	const presentation = getToolPresentation(
		toolUseConfirm.tool.name,
		toolUseConfirm.input,
		toolUseConfirm.description
	);
	const panelWidth = Math.min(116, Math.max(36, columns - 4));
	const contentWidth = Math.max(24, panelWidth - 4);
	const divider = horizontalRule(contentWidth);
	const fileName = basename(presentation.primary) || presentation.primary;
	const action = toolUseConfirm.tool.name === 'Write' ? 'Write' : 'Edit';
	const titleText = `${action} ${fileName}`;
	const pathText = getDisplayPath(presentation.primary);
	const optionRows = Math.max(2, (options?.length ?? 3) + 1);

	return (
		<Box
			flexDirection="column"
			alignSelf="flex-start"
			width={panelWidth}
			paddingX={1}
			marginTop={1}
		>
			<Text color={UI_COLORS.border}>{divider}</Text>
			<Box flexDirection="row">
				<Text color={UI_COLORS.warning} bold>
					?{' '}
				</Text>
				<Text color={UI_COLORS.textPrimary} bold>
					{fitDisplay(titleText, contentWidth - 2)}
				</Text>
			</Box>
			{pathText !== fileName ? (
				<Text color={UI_COLORS.textMuted}>
					{fitDisplay(pathText, contentWidth)}
				</Text>
			) : null}
			<FileToolPermissionPreview
				toolName={toolUseConfirm.tool.name}
				input={toolUseConfirm.input}
				width={contentWidth}
				maxLines={maxPreviewLines}
				showOmitted
				compact
			/>
			<Box flexDirection="column" marginTop={1} minHeight={optionRows}>
				{statusText ? (
					<Text color={UI_COLORS.accent}>
						{fitDisplay(statusText, contentWidth)}
					</Text>
				) : (
					options?.map((option, index) => {
						const selected = selectedIndex === index;

						return (
							<Text
								key={option.key}
								color={
									selected
										? option.color
										: UI_COLORS.textSecondary
								}
								bold={selected}
							>
								{fitDisplay(
									`${selected ? '› ' : '  '}[${option.hotkey}] ${option.label}`,
									contentWidth
								)}
							</Text>
						);
					})
				)}
				{statusText ? null : (
					<Text color={UI_COLORS.textMuted}>
						{fitDisplay(
							'↑/↓ select · Enter confirm · Esc cancel',
							contentWidth
						)}
					</Text>
				)}
			</Box>
		</Box>
	);
}

export function PermissionRequest({
	toolUseConfirm,
	toolUseContext,
	onDone,
	onReject,
	currentMessageCount,
	onTrustSession,
	toolResultReady,
	planResultReady
}: PermissionRequestProps): React.ReactNode {
	if (
		toolUseConfirm.tool.name === 'EnterPlanMode' ||
		toolUseConfirm.tool.name === 'ExitPlanMode'
	) {
		return (
			<PlanModePermissionRequest
				toolUseConfirm={toolUseConfirm}
				toolUseContext={toolUseContext}
				onDone={onDone}
				onReject={onReject}
				toolResultReady={toolResultReady}
				planResultReady={planResultReady}
				verbose={false}
			/>
		);
	}
	if (toolUseConfirm.tool.name === 'Bash') {
		return (
			<BashPermissionRequest
				toolUseConfirm={toolUseConfirm}
				toolUseContext={toolUseContext}
				onDone={onDone}
				onReject={onReject}
				onTrustSession={onTrustSession}
				toolResultReady={toolResultReady}
				verbose={false}
				currentMessageCount={currentMessageCount}
			/>
		);
	}

	if (
		toolUseConfirm.tool.name === 'PowerShell' ||
		toolUseConfirm.tool.name === 'powershell'
	) {
		return (
			<PowerShellPermissionRequest
				toolUseConfirm={toolUseConfirm}
				toolUseContext={toolUseContext}
				onDone={onDone}
				onReject={onReject}
				onTrustSession={onTrustSession}
				toolResultReady={toolResultReady}
				verbose={false}
				currentMessageCount={currentMessageCount}
			/>
		);
	}

	// AskUserQuestion uses the permission queue only as a transport for an
	// interactive prompt. It is not a permission decision, so bypass the
	// generic allow/deny card entirely.
	if (toolUseConfirm.tool.name === ASK_USER_QUESTION_TOOL_NAME) {
		return (
			<AskUserQuestionPermissionRequest
				toolUseConfirm={toolUseConfirm}
				toolUseContext={toolUseContext}
				onDone={onDone}
				onReject={onReject}
				verbose={false}
				currentMessageCount={currentMessageCount}
			/>
		);
	}

	const { columns, rows } = useWindowSize();
	const presentation = getToolPresentation(
		toolUseConfirm.tool.name,
		toolUseConfirm.input,
		toolUseConfirm.description
	);
	const panelWidth = Math.min(120, Math.max(60, columns - 4));
	const contentWidth = Math.max(32, panelWidth - 6);
	const [selectedIndex, setSelectedIndex] = React.useState(
		presentation.isDangerous ? 1 : 0
	);
	const [applyingLabel, setApplyingLabel] = React.useState<string | null>(null);
	const didResolveRef = React.useRef(false);
	const isFileMutationTool = isFileMutationToolName(toolUseConfirm.tool.name);
	const abortSignal = toolUseContext.abortController.signal;

	React.useEffect(() => {
		if (!applyingLabel) {
			return;
		}
		if (toolResultReady || abortSignal.aborted) {
			onDone();
			return;
		}
		const handleAbort = () => onDone();
		abortSignal.addEventListener('abort', handleAbort, { once: true });
		// For generic tools (e.g. network/MCP calls) release after a brief
		// height-stabilizing frame so progress remains visible; file edits are
		// synchronous and wait for toolResultReady.
		const fallbackTimer = isFileMutationTool
			? null
			: setTimeout(onDone, 180);
		return () => {
			abortSignal.removeEventListener('abort', handleAbort);
			if (fallbackTimer) {
				clearTimeout(fallbackTimer);
			}
		};
	}, [abortSignal, applyingLabel, isFileMutationTool, onDone, toolResultReady]);

	const startResolution = React.useCallback(
		(label: string, action: () => void | Promise<void>) => {
			if (didResolveRef.current) {
				return;
			}

			didResolveRef.current = true;
			setApplyingLabel(label);
			void Promise.resolve().then(action);
		},
		[]
	);

	const reject = React.useCallback(() => {
		onReject();
		startResolution('Cancelling…', () => {
			toolUseConfirm.onReject();
		});
	}, [onReject, startResolution, toolUseConfirm]);

	const allow = React.useCallback(
		(permissionUpdates: PermissionUpdate[] = []) => {
			startResolution('Applying…', () => {
				toolUseConfirm.onAllow(
					toolUseConfirm.input,
					permissionUpdates
				);
			});
		},
		[startResolution, toolUseConfirm]
	);

	const allowAllCommands = React.useCallback(() => {
		toolUseContext.setAppState(prev => ({
			...prev,
			toolPermissionContext: {
				...prev.toolPermissionContext,
				mode: 'bypassPermissions'
			}
		}));
		onTrustSession?.(toolUseConfirm.toolUseID);
		allow();
	}, [allow, onTrustSession, toolUseConfirm.toolUseID, toolUseContext]);

	const bypassAvailable =
		toolUseContext.getAppState().toolPermissionContext
			.isBypassPermissionsModeAvailable;
	const options = React.useMemo<PermissionOption[]>(
		() => [
			{
				key: 'a',
				hotkey: 'A',
				label: '允许这一次',
				color: UI_COLORS.success,
				action: () => allow()
			},
			...(bypassAvailable
				? [
					{
						key: 'b',
						hotkey: 'B',
						label: '信任本次会话',
						help: 'Allows later commands in this session without prompting.',
						color: UI_COLORS.warning,
						action: allowAllCommands
					}
				]
				: []),
			{
				key: 'd',
				hotkey: 'D',
				label: '不允许',
				color: UI_COLORS.textPrimary,
				action: reject
			}
		],
		[allow, allowAllCommands, bypassAvailable, reject]
	);

	React.useEffect(() => {
		setSelectedIndex(current => Math.min(current, options.length - 1));
	}, [options.length]);

	useInput(
		(input, key, event) => {
			if (isScrollNavigationKey(input, key)) {
				return;
			}

			if (didResolveRef.current) {
				event.stopImmediatePropagation();
				return;
			}

			event.stopImmediatePropagation();
			toolUseConfirm.onUserInteraction();

			if (key.leftArrow || key.upArrow) {
				setSelectedIndex(current =>
					current === 0 ? options.length - 1 : current - 1
				);
				return;
			}

			if (key.rightArrow || key.downArrow || key.tab) {
				setSelectedIndex(current => (current + 1) % options.length);
				return;
			}

			if (key.escape || (key.ctrl && input === 'c')) {
				reject();
				return;
			}

			if (key.return) {
				options[selectedIndex]?.action();
				return;
			}

			const option = options.find(item => item.key === input.toLowerCase());
			if (option) {
				option.action();
			}
		},
		{ isActive: true }
	);

	if (isFileMutationTool) {
		return (
			<FileMutationPermissionPanel
				toolUseConfirm={toolUseConfirm}
				selectedIndex={selectedIndex}
				options={options}
				statusText={applyingLabel ?? undefined}
			/>
		);
	}

	const toolIdentity = getMcpToolIdentity(toolUseConfirm.tool);
	const inputLines = getCompactInputLines(toolUseConfirm.input, 1);
	const defaultContentWidth = Math.max(24, columns - 6);
	const divider = horizontalRule(defaultContentWidth);
	const minCardHeight = options.length + 6;

	return (
		<Box
			flexDirection="column"
			paddingX={1}
			marginTop={1}
			minHeight={minCardHeight}
		>
			<Text color={UI_COLORS.border}>{divider}</Text>
			<Box flexDirection="row">
				<Text color={UI_COLORS.accent} bold>
					?{' '}
				</Text>
				<Text color={UI_COLORS.textPrimary} bold>
					{fitDisplay(
						`Efrex 想要调用 ${toolIdentity.toolName}`,
						defaultContentWidth - 2
					)}
				</Text>
			</Box>
			<Text color={UI_COLORS.textSecondary}>
				{fitDisplay(
					`意图：${toolUseConfirm.description || presentation.intent}`,
					defaultContentWidth
				)}
			</Text>
			<Text color={UI_COLORS.textMuted}>
				{fitDisplay(
					`${toolIdentity.serverName ? `${toolIdentity.serverName} · ` : ''}${inputLines[0] ?? ''}`,
					defaultContentWidth
				)}
			</Text>
			<Box flexDirection="column" minHeight={options.length + 1}>
				{applyingLabel ? (
					<Text color={UI_COLORS.accent}>{applyingLabel}</Text>
				) : (
					<>
						{options.map((option, index) => {
							const selected = selectedIndex === index;
							return (
								<Text
									key={option.key}
									color={
										selected
											? option.color
											: UI_COLORS.textSecondary
									}
									bold={selected}
								>
									{fitDisplay(
										`${selected ? '› ' : '  '}[${option.hotkey}] ${option.label}`,
										defaultContentWidth
									)}
								</Text>
							);
						})}
						<Text color={UI_COLORS.textMuted}>
							{fitDisplay(
								'↑/↓ select · Enter confirm · Esc decline',
								defaultContentWidth
							)}
						</Text>
					</>
				)}
			</Box>
		</Box>
	);
}
