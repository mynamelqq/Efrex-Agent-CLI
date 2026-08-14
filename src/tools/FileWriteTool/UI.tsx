import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/index.mjs';
import type { StructuredPatchHunk } from 'diff';
import { relative } from 'path';
import * as React from 'react';
import { MessageResponse } from 'src/components/MessageResponse.js';
import { extractTag } from 'src/utils/messages.js';
import { FallbackToolUseErrorMessage } from 'src/components/FallbackToolUseErrorMessage.js';
import { FileEditToolUpdatedMessage } from 'src/components/FileEditToolUpdatedMessage.js';
import { FileEditToolUseRejectedMessage } from 'src/components/FileEditToolUseRejectedMessage.js';
import { StructuredDiffList } from 'src/components/StructuredDiffList.js';
import { Box, Text } from 'src/ink';
import { FilePathLink } from 'src/components/FilePathLink.js';
import type { ToolProgressData } from 'src/Tool.js';
import type { ProgressMessage } from 'src/package/message';
import { getCwd } from 'src/utils/cwd.js';
import { getDisplayPath } from 'src/utils/file.js';
// import { getPlansDirectory } from 'src/utils/plans.js';
import type { Output } from './FileWriteTool.js';
import { useWindowSize } from 'src/ink.js';

const MAX_LINES_TO_RENDER = 50;
// Model output uses \n regardless of platform, so always split on \n.
// os.EOL is \r\n on Windows, which would give numLines=1 for all files.
const EOL = '\n';

/**
 * Count visible lines in file content. A trailing newline is treated as a
 * line terminator (not a new empty line), matching editor line numbering.
 */
export function countLines(content: string): number {
	const parts = content.split(EOL);
	return content.endsWith(EOL) ? parts.length - 1 : parts.length;
}

export function createAddedFilePatch(content: string): StructuredPatchHunk {
	const lines = content.length === 0 ? [] : content.split(EOL);
	if (content.endsWith(EOL)) lines.pop();

	return {
		oldStart: 1,
		oldLines: 0,
		newStart: 1,
		newLines: lines.length,
		lines: lines.map(line => `+${line}`)
	};
}

function FileWriteToolCreatedMessage({
	filePath,
	content,
	verbose
}: {
	filePath: string;
	content: string;
	verbose: boolean;
}): React.ReactNode {
	const { columns } = useWindowSize();
	const numLines = countLines(content);
	const plusLines = numLines - MAX_LINES_TO_RENDER;
	const visibleContent = verbose
		? content
		: content.split(EOL).slice(0, MAX_LINES_TO_RENDER).join(EOL);
	const patch = createAddedFilePatch(visibleContent);

	return (
		<Box flexDirection="column">
			<Text dimColor>
				── Write {verbose ? filePath : relative(getCwd(), filePath)}
			</Text>
			{patch.lines.length > 0 ? (
				<StructuredDiffList
					hunks={[patch]}
					dim={false}
					width={Math.max(20, columns - 12)}
					filePath={filePath}
					firstLine={null}
				/>
			) : (
				<Text color="ansi:blackBright">(No content)</Text>
			)}
			{!verbose && plusLines > 0 && (
				<Text dimColor>
					… +{plusLines} {plusLines === 1 ? 'line' : 'lines'}
				</Text>
			)}
		</Box>
	);
}

export function userFacingName(
	input: Partial<{ file_path: string; content: string }> | undefined
): string {
	// if (input?.file_path?.startsWith(getPlansDirectory())) {
	//   return 'Updated plan';
	// }
	return 'Write';
}

/** Gates fullscreen click-to-expand. Only `create` truncates (to
 *  MAX_LINES_TO_RENDER); `update` renders the full diff regardless of verbose.
 *  Called per visible message on hover/scroll, so early-exit after finding the
 *  (MAX+1)th line instead of splitting the whole (possibly huge) content. */
export function isResultTruncated({ type, content }: Output): boolean {
	if (type !== 'create') return false;
	let pos = 0;
	for (let i = 0; i < MAX_LINES_TO_RENDER; i++) {
		pos = content.indexOf(EOL, pos);
		if (pos === -1) return false;
		pos++;
	}
	// countLines treats a trailing EOL as a terminator, not a new line
	return pos < content.length;
}

export function getToolUseSummary(
	input: Partial<{ file_path: string; content: string }> | undefined
): string | null {
	if (!input?.file_path) {
		return null;
	}
	return getDisplayPath(input.file_path);
}

export function renderToolUseMessage(
	input: Partial<{ file_path: string; content: string }>,
	{ verbose }: { verbose: boolean }
): React.ReactNode {
	if (!input.file_path) {
		return null;
	}
	// For plan files, path is already in userFacingName
	// if (input.file_path.startsWith(getPlansDirectory())) {
	//   return '';
	// }
	return (
		<FilePathLink filePath={input.file_path}>
			{verbose ? input.file_path : getDisplayPath(input.file_path)}
		</FilePathLink>
	);
}

export function renderToolUseRejectedMessage(
	{ file_path }: { file_path: string; content: string },
	{ style, verbose }: { style?: 'condensed'; verbose: boolean }
): React.ReactNode {
	return (
		<FileEditToolUseRejectedMessage
			file_path={file_path}
			operation="write"
			style={style}
			verbose={verbose}
		/>
	);
}

export function renderToolUseErrorMessage(
	result: ToolResultBlockParam['content'],
	{ verbose }: { verbose: boolean }
): React.ReactNode {
	if (
		!verbose &&
		typeof result === 'string' &&
		extractTag(result, 'tool_use_error')
	) {
		return (
			<MessageResponse>
				<Text color="error">Error writing file</Text>
			</MessageResponse>
		);
	}
	return <FallbackToolUseErrorMessage result={result} verbose={verbose} />;
}

export function renderToolResultMessage(
	{ filePath, content, structuredPatch, type, originalFile }: Output,
	_progressMessagesForMessage: ProgressMessage<ToolProgressData>[],
	{ style, verbose }: { style?: 'condensed'; verbose: boolean }
): React.ReactNode {
	switch (type) {
		case 'create': {
			const isPlanFile = false;

			// Plan files: invert condensed behavior
			// - Regular mode: just show hint (user can type /plan to see full content)
			// - Condensed mode (subagent view): show full content
			if (isPlanFile && !verbose) {
				if (style !== 'condensed') {
					return (
						<MessageResponse>
							<Text dimColor>/plan to preview</Text>
						</MessageResponse>
					);
				}
			}
			return (
				<FileWriteToolCreatedMessage
					filePath={filePath}
					content={content}
					verbose={verbose}
				/>
			);
		}
		case 'update': {
			const isPlanFile = false;
			return (
				<FileEditToolUpdatedMessage
					filePath={filePath}
					structuredPatch={structuredPatch}
					style={style}
					verbose={verbose}
					previewHint={isPlanFile ? '/plan to preview' : undefined}
					originalFile={originalFile ?? undefined}
				/>
			);
		}
	}
}
