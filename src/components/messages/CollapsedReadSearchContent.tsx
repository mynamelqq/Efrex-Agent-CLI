import React, { useEffect, useRef, useState } from 'react';
import { Box, Text } from '../../ink.js';
import type { Tools } from '../../Tool.js';
import type { CollapsedReadSearchGroup } from '../../types/message.js';
import { getToolUseIdsFromCollapsedGroup } from '../../utils/collapseReadSearch.js';
import { getDisplayPath } from '../../utils/file.js';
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
		<Box minWidth={2}>
			<Text color={error ? 'redBright' : active ? 'cyanBright' : 'green'}>
				{active ? '• ' : error ? '● ' : '✓ '}
			</Text>
		</Box>
	);
}

function CtrlOToExpand(): React.ReactNode {
	return <Text dimColor>(Ctrl+O to expand)</Text>;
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

	if (parts.length === 0) return null;
	const summary = parts.join(', ');
	const normalizedSummary = summary[0]!.toUpperCase() + summary.slice(1);
	return (
		<Box flexDirection="column" backgroundColor={bg}>
			<Box flexDirection="row">
				<ToolUseLoader active={active} error={hasError} />
				<Text dimColor={!active}>
					{normalizedSummary}{active ? '… ' : ' '}<CtrlOToExpand />
				</Text>
			</Box>
			{active && hint ? (
				<Box flexDirection="row">
					<Box width={5} flexShrink={0}><Text dimColor>{'  ⎿  '}</Text></Box>
					<Box flexDirection="column" flexGrow={1}><Text dimColor>{hint}</Text></Box>
				</Box>
			) : null}
		</Box>
	);
}
