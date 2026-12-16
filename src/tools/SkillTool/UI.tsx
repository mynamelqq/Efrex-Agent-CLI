import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/index.mjs';
import * as React from 'react';
import { Byline } from '@anthropic/ink';
import type { z } from 'zod/v4';
import { Box, Text } from 'src/ink.js';
import { FallbackToolUseErrorMessage } from 'src/components/FallbackToolUseErrorMessage.js';
import { FallbackToolUseRejectedMessage } from 'src/components/FallbackToolUseRejectedMessage.js';
import { MessageResponse } from 'src/components/MessageResponse.js';
import type { Command } from 'src/types/command.js';
import type { Tools } from 'src/Tool.js';
import type { ProgressMessage } from 'src/package/message.js';
import { plural } from 'src/utils/stringUtils.js';
import type { inputSchema, Output, Progress } from './SkillTool.js';

type Input = z.infer<ReturnType<typeof inputSchema>>;

const MAX_PROGRESS_MESSAGES_TO_SHOW = 3;
const INITIALIZING_TEXT = 'Initializing…';

function summarizeProgressMessage(progressMessage: ProgressMessage<Progress>): string {
	const msg = progressMessage.data?.message;
	if (!msg || !('message' in msg) || !msg.message) {
		return 'Running skill…';
	}
	const content = msg.message.content;
	if (typeof content === 'string') {
		return content.split('\n')[0]?.trim() || 'Running skill…';
	}
	if (Array.isArray(content)) {
		for (const block of content) {
			if (block && typeof block === 'object') {
				if (block.type === 'tool_use' && 'name' in block && typeof block.name === 'string') {
					return `Using ${block.name}…`;
				}
				if (block.type === 'text' && 'text' in block && typeof block.text === 'string') {
					const firstLine = block.text.split('\n')[0]?.trim();
					if (firstLine) {
						return firstLine;
					}
				}
			}
		}
	}
	return 'Running skill…';
}

export function renderToolResultMessage(output: Output): React.ReactNode {
	// Handle forked skill result
	if ('status' in output && output.status === 'forked') {
		return (
			<MessageResponse height={1}>
				<Text>
					<Byline>{['Done']}</Byline>
				</Text>
			</MessageResponse>
		);
	}

	const parts: string[] = ['Successfully loaded skill'];

	// Show tools count (only for inline skills)
	if ('allowedTools' in output && output.allowedTools && output.allowedTools.length > 0) {
		const count = output.allowedTools.length;
		parts.push(`${count} ${plural(count, 'tool')} allowed`);
	}

	// Show model if non-default (only for inline skills)
	if ('model' in output && output.model) {
		parts.push(output.model);
	}

	return (
		<MessageResponse height={1}>
			<Text>
				<Byline>{parts}</Byline>
			</Text>
		</MessageResponse>
	);
}

export function renderToolUseMessage(
	{ skill }: Partial<Input>,
	{ commands }: { commands?: unknown[] },
): React.ReactNode {
	if (!skill) {
		return null;
	}
	const typedCommands = commands as Command[] | undefined;
	// Look up the command to check if it came from the legacy /commands folder
	const command = typedCommands?.find(c => c.name === skill);
	const displayName =
		command?.loadedFrom === 'commands_DEPRECATED' ? `/${skill}` : skill;
	return displayName;
}

export function renderToolUseProgressMessage(
	progressMessages: ProgressMessage<Progress>[],
	{
		verbose,
	}: {
		tools: Tools;
		verbose: boolean;
	},
): React.ReactNode {
	if (!progressMessages.length) {
		return (
			<MessageResponse height={1}>
				<Text dimColor>{INITIALIZING_TEXT}</Text>
			</MessageResponse>
		);
	}

	const displayedMessages = verbose
		? progressMessages
		: progressMessages.slice(-MAX_PROGRESS_MESSAGES_TO_SHOW);
	const hiddenCount = progressMessages.length - displayedMessages.length;

	return (
		<MessageResponse>
			<Box flexDirection="column">
				{displayedMessages.map(progressMessage => (
					<Box key={progressMessage.uuid} height={1} overflow="hidden">
						<Text dimColor>{summarizeProgressMessage(progressMessage)}</Text>
					</Box>
				))}
				{hiddenCount > 0 && (
					<Text dimColor>
						+{hiddenCount} more tool {plural(hiddenCount, 'use')}
					</Text>
				)}
			</Box>
		</MessageResponse>
	);
}

export function renderToolUseRejectedMessage(
	_input: Input,
	{
		progressMessagesForMessage,
		tools,
		verbose,
	}: {
		progressMessagesForMessage: ProgressMessage<Progress>[];
		tools: Tools;
		verbose: boolean;
	},
): React.ReactNode {
	return (
		<>
			{progressMessagesForMessage.length > 0 &&
				renderToolUseProgressMessage(progressMessagesForMessage, {
					tools,
					verbose,
				})}
			<FallbackToolUseRejectedMessage />
		</>
	);
}

export function renderToolUseErrorMessage(
	result: ToolResultBlockParam['content'],
	{
		progressMessagesForMessage,
		tools,
		verbose,
	}: {
		progressMessagesForMessage: ProgressMessage<Progress>[];
		tools: Tools;
		verbose: boolean;
	},
): React.ReactNode {
	return (
		<>
			{progressMessagesForMessage.length > 0 &&
				renderToolUseProgressMessage(progressMessagesForMessage, {
					tools,
					verbose,
				})}
			<FallbackToolUseErrorMessage result={result} verbose={verbose} />
		</>
	);
}
