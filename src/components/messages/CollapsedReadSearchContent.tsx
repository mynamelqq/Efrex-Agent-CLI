import React, { useEffect, useRef, useState } from 'react';
import { Box, Text } from '../../ink.js';
import type { Tools } from '../../Tool.js';
import type { CollapsedReadSearchGroup } from '../../types/message.js';
import { getToolUseIdsFromCollapsedGroup } from '../../utils/collapseReadSearch.js';
import { getDisplayPath } from '../../utils/file.js';
import { UI_COLORS } from '../../utils/uiTheme.js';
import { useSelectedMessageBg } from '../messageActions.js';

const MIN_HINT_DISPLAY_MS = 700;

type Props = {
	message: CollapsedReadSearchGroup;
	inProgressToolUseIDs: Set<string>;
	shouldAnimate: boolean;
	verbose: boolean;
	tools: Tools;
	isActiveGroup?: boolean;
};

function useMinDisplayTime<T>(value: T, minMs: number): T {
	const [displayed, setDisplayed] = useState(value);
	const changedAt = useRef(Date.now());

	useEffect(() => {
		const elapsed = Date.now() - changedAt.current;
		const delay = Math.max(0, minMs - elapsed);
		const timer = setTimeout(() => {
			changedAt.current = Date.now();
			setDisplayed(value);
		}, delay);
		return () => clearTimeout(timer);
	}, [value, minMs]);

	return displayed;
}

function ToolUseLoader({ active, error }: { active: boolean; error: boolean }): React.ReactNode {
	return (
		<Box minWidth={3}>
			<Text color={error ? UI_COLORS.error : active ? UI_COLORS.accent : UI_COLORS.success}>
				{active ? '•  ' : error ? '✗  ' : '✓  '}
			</Text>
		</Box>
	);
}

function CtrlOToExpand(): React.ReactNode {
	return <Text color={UI_COLORS.textMuted}>(Ctrl+O)</Text>;
}

function getToolUseBlocks(message: CollapsedReadSearchGroup): Array<{
	id: string;
	name: string;
	input: unknown;
}> {
	const blocks: Array<{ id: string; name: string; input: unknown }> = [];
	for (const groupedMessage of message.messages) {
		const assistantMessages =
			groupedMessage.type === 'grouped_tool_use'
				? groupedMessage.messages
				: groupedMessage.type === 'assistant'
					? [groupedMessage]
					: [];
		for (const assistantMessage of assistantMessages) {
			const content = Array.isArray(assistantMessage.message?.content)
				? assistantMessage.message.content[0]
				: undefined;
			if (content?.type === 'tool_use') {
				blocks.push({
					id: content.id,
					name: content.name,
					input: content.input,
				});
			}
		}
	}
	return blocks;
}

function describeInput(input: unknown): string {
	if (!input || typeof input !== 'object') return '';
	const record = input as Record<string, unknown>;
	for (const key of ['file_path', 'path', 'pattern', 'query', 'command']) {
		const value = record[key];
		if (typeof value === 'string' && value.length > 0) {
			return value.replace(/\s+/g, ' ').slice(0, 180);
		}
	}
	return '';
}

function getTaskActivityRows(message: CollapsedReadSearchGroup): Array<{
	id: string;
	kind: 'create' | 'update';
	text: string;
	detail?: string;
	error: boolean;
}> {
	const results = new Map<string, { content: unknown; error: boolean }>();
	for (const groupedMessage of message.messages) {
		if (groupedMessage.type !== 'user' || !Array.isArray(groupedMessage.message?.content)) continue;
		for (const block of groupedMessage.message.content) {
			if (block.type === 'tool_result') {
				results.set(block.tool_use_id, {
					content: block.content,
					error: block.is_error === true,
				});
			}
		}
	}

	return getToolUseBlocks(message)
		.filter(block => block.name === 'TaskCreate' || block.name === 'TaskUpdate')
		.map(block => {
			const input = (block.input ?? {}) as Record<string, unknown>;
			const result = results.get(block.id);
			const resultText = typeof result?.content === 'string' ? result.content : '';
			const resultId = resultText.match(/Task #([^\s]+)/)?.[1];
			const taskId =
				typeof input.taskId === 'string' ? input.taskId : resultId;
			if (block.name === 'TaskCreate') {
				const subject = typeof input.subject === 'string' ? input.subject : '';
				return {
					id: block.id,
					kind: 'create',
					text: 'Created task',
					error: result?.error ?? false,
				};
			}
			const transition = resultText.match(/\(([^()]+)\s*→\s*([^()]+)\)/);
			return {
				id: block.id,
				kind: 'update',
				text: 'Updated task',
				detail: transition
					? `status: ${transition[1]} → ${transition[2]}`
					: undefined,
				error: result?.error ?? false,
			};
		});
}

export function CollapsedReadSearchContent({
	message,
	inProgressToolUseIDs,
	verbose,
	isActiveGroup = false,
}: Props): React.ReactNode {
	const bg = useSelectedMessageBg();
	const maxReadCount = useRef(0);
	const maxSearchCount = useRef(0);
	const maxListCount = useRef(0);
	maxReadCount.current = Math.max(maxReadCount.current, message.readCount);
	maxSearchCount.current = Math.max(maxSearchCount.current, message.searchCount);
	maxListCount.current = Math.max(maxListCount.current, message.listCount);

	const toolUseIds = getToolUseIdsFromCollapsedGroup(message);
	const active = isActiveGroup || toolUseIds.some(id => inProgressToolUseIDs.has(id));
	const hasError = message.messages.some(groupedMessage => {
		if (groupedMessage.type !== 'user' || !Array.isArray(groupedMessage.message?.content)) return false;
		return groupedMessage.message.content.some(
			block => block.type === 'tool_result' && block.is_error === true,
		);
	});
	const fallbackHint = message.readFilePaths.at(-1);
	const hint = useMinDisplayTime(
		message.latestDisplayHint ??
			(fallbackHint ? getDisplayPath(fallbackHint) : message.searchArgs.at(-1)),
		MIN_HINT_DISPLAY_MS,
	);
	const taskActivities = getTaskActivityRows(message);
	const createActivities = taskActivities.filter(activity => activity.kind === 'create');
	const updateActivities = taskActivities.filter(activity => activity.kind === 'update');
	const visibleTaskActivities: Array<{
		id: string;
		text: string;
		detail?: string;
		error: boolean;
		active: boolean;
	}> = [
		...(createActivities.length > 1
			? [{
					id: `task-create-summary-${createActivities.map(activity => activity.id).join('-')}`,
					text: `Created ${createActivities.length} tasks`,
					error: createActivities.some(activity => activity.error),
					active: createActivities.some(activity => inProgressToolUseIDs.has(activity.id)),
				}]
			: createActivities.map(activity => ({
					...activity,
					active: inProgressToolUseIDs.has(activity.id),
				}))),
		...(updateActivities.length > 0
			? [{
					id: `task-update-summary-${updateActivities.map(activity => activity.id).join('-')}`,
					text: `Updated ${updateActivities.length} task${updateActivities.length === 1 ? '' : 's'}`,
					error: updateActivities.some(activity => activity.error),
					active: updateActivities.some(activity => inProgressToolUseIDs.has(activity.id)),
				}]
			: []),
	];

	if (verbose) {
		return (
			<Box flexDirection="column" backgroundColor={bg}>
				{getToolUseBlocks(message).map(block => {
					const detail = describeInput(block.input);
					return (
						<Box key={block.id} flexDirection="row" marginTop={1}>
							<ToolUseLoader active={inProgressToolUseIDs.has(block.id)} error={false} />
							<Text>
								<Text bold>{block.name}</Text>
								{detail ? <Text dimColor>({detail})</Text> : null}
							</Text>
						</Box>
					);
				})}
			</Box>
		);
	}

	const parts: string[] = [];
	const verb = (present: string, past: string) => (active ? present : past);
	if (maxSearchCount.current > 0) parts.push(`${verb('Searching for', 'Searched for')} ${maxSearchCount.current} ${maxSearchCount.current === 1 ? 'pattern' : 'patterns'}`);
	if (maxReadCount.current > 0) parts.push(`${verb('reading', 'read')} ${maxReadCount.current} ${maxReadCount.current === 1 ? 'file' : 'files'}`);
	if (maxListCount.current > 0) parts.push(`${verb('listing', 'listed')} ${maxListCount.current} ${maxListCount.current === 1 ? 'directory' : 'directories'}`);
	if ((message.mcpCallCount ?? 0) > 0) parts.push(`${verb('querying', 'queried')} ${message.mcpServerNames?.join(', ') || 'MCP'}`);
	if ((message.bashCount ?? 0) > 0) parts.push(`${verb('running', 'ran')} ${message.bashCount} bash ${message.bashCount === 1 ? 'command' : 'commands'}`);
	if (message.memoryReadCount > 0) parts.push(`${verb('recalling', 'recalled')} ${message.memoryReadCount} ${message.memoryReadCount === 1 ? 'memory' : 'memories'}`);
	if (message.memorySearchCount > 0) parts.push(`${verb('searching', 'searched')} memories`);
	if (message.memoryWriteCount > 0) parts.push(`${verb('writing', 'wrote')} ${message.memoryWriteCount} ${message.memoryWriteCount === 1 ? 'memory' : 'memories'}`);

	if (parts.length === 0 && visibleTaskActivities.length === 0) return null;
	const summary = parts.join(', ');
	const normalizedSummary = summary
		? summary[0]!.toUpperCase() + summary.slice(1)
		: '';
	return (
		<Box flexDirection="column" backgroundColor={bg}>
			{visibleTaskActivities.map(activity => (
				<Box key={activity.id} flexDirection="column">
					<Box flexDirection="row">
						<ToolUseLoader
							active={activity.active}
							error={activity.error}
						/>
						<Text dimColor={activity.active}>
							{activity.text}{activity.active ? '… ' : ' '}
							<CtrlOToExpand />
						</Text>
					</Box>
					{activity.detail ? (
						<Text dimColor>{`  ${activity.detail}`}</Text>
					) : null}
				</Box>
			))}
			{normalizedSummary ? (
				<Box flexDirection="row">
					<ToolUseLoader active={active} error={hasError} />
					<Text color={active ? UI_COLORS.textPrimary : UI_COLORS.textSecondary}>
						{normalizedSummary}{active ? '… ' : ' '}<CtrlOToExpand />
					</Text>
				</Box>
			) : null}
			{active && hint ? (
				<Box flexDirection="row">
					<Box width={5} flexShrink={0}><Text color={UI_COLORS.textMuted}>{'  ⎿  '}</Text></Box>
					<Box flexDirection="column" flexGrow={1}><Text color={UI_COLORS.textMuted} wrap="truncate-end">{hint}</Text></Box>
				</Box>
			) : null}
		</Box>
	);
}
