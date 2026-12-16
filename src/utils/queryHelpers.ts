import type { Message } from '../package/message.js';
import { FILE_EDIT_TOOL_NAME } from '../tools/FileEditTool/constants.js';
import {
	FILE_READ_TOOL_NAME,
	FILE_UNCHANGED_STUB
} from '../tools/FileReadTool/prompt.js';
import { FILE_WRITE_TOOL_NAME } from '../tools/FileWriteTool/prompt.js';
import { isFsInaccessible } from './errors.js';
import { getFileModificationTime, stripLineNumberPrefix } from './file.js';
import { readFileSyncWithMetadata } from './fileRead.js';
import {
	createFileStateCacheWithSizeLimit,
	type FileStateCache
} from './fileStateCache.js';
import { expandPath } from './path.js';

// Small cache size for ask operations which typically access few files
// during permission prompts or limited tool operations
const ASK_READ_FILE_STATE_CACHE_SIZE = 10;

type FileReadToolInput = {
	file_path?: string;
	offset?: number;
	limit?: number;
};

/** Transcript JSON may deserialize Write tool `content` as a nested object — LRU needs strings. */
function coerceToolContentToString(value: unknown): string {
	if (typeof value === 'string') return value;
	if (value === null || value === undefined) return '';
	if (typeof value === 'object') return JSON.stringify(value);
	return String(value);
}

/**
 * Reconstruct a FileStateCache from conversation message history.
 * Used for resume flows so Edit/Write tools know which files were already read
 * or modified in earlier turns of the resumed session.
 */
export function extractReadFilesFromMessages(
	messages: Message[],
	cwd: string,
	maxSize: number = ASK_READ_FILE_STATE_CACHE_SIZE
): FileStateCache {
	const cache = createFileStateCacheWithSizeLimit(maxSize);

	// First pass: find all FileReadTool/FileWriteTool/FileEditTool uses in assistant messages
	const fileReadToolUseIds = new Map<string, string>(); // toolUseId -> filePath
	const fileWriteToolUseIds = new Map<
		string,
		{ filePath: string; content: string }
	>(); // toolUseId -> { filePath, content }
	const fileEditToolUseIds = new Map<string, string>(); // toolUseId -> filePath

	for (const message of messages) {
		if (
			message.type === 'assistant' &&
			Array.isArray(message.message?.content)
		) {
			for (const content of message.message.content) {
				if (
					content.type === 'tool_use' &&
					content.name === FILE_READ_TOOL_NAME
				) {
					const input = content.input as FileReadToolInput | undefined;
					// Ranged reads are not added to the cache.
					if (
						input?.file_path &&
						input?.offset === undefined &&
						input?.limit === undefined
					) {
						const absolutePath = expandPath(input.file_path, cwd);
						fileReadToolUseIds.set(content.id, absolutePath);
					}
				} else if (
					content.type === 'tool_use' &&
					content.name === FILE_WRITE_TOOL_NAME
				) {
					const input = content.input as
						| { file_path?: string; content?: unknown }
						| undefined;
					if (
						input?.file_path &&
						input.content !== undefined &&
						input.content !== null
					) {
						const absolutePath = expandPath(input.file_path, cwd);
						fileWriteToolUseIds.set(content.id, {
							filePath: absolutePath,
							content: coerceToolContentToString(input.content)
						});
					}
				} else if (
					content.type === 'tool_use' &&
					content.name === FILE_EDIT_TOOL_NAME
				) {
					// Edit's input has old_string/new_string, not the resulting content.
					// Track the path so the second pass can read current disk state.
					const input = content.input as
						| { file_path?: string }
						| undefined;
					if (input?.file_path) {
						const absolutePath = expandPath(input.file_path, cwd);
						fileEditToolUseIds.set(content.id, absolutePath);
					}
				}
			}
		}
	}

	// Second pass: find corresponding tool results and extract content
	for (const message of messages) {
		if (
			message.type === 'user' &&
			Array.isArray(message.message?.content)
		) {
			for (const content of message.message.content) {
				if (
					typeof content === 'string' ||
					content.type !== 'tool_result' ||
					!content.tool_use_id
				) {
					continue;
				}

				// Handle Read tool results
				const readFilePath = fileReadToolUseIds.get(
					content.tool_use_id
				);
				if (
					readFilePath &&
					typeof content.content === 'string' &&
					// Dedup stubs contain no file content — the earlier real Read
					// already cached it. Chronological last-wins would otherwise
					// overwrite the real entry with stub text.
					!content.content.startsWith(FILE_UNCHANGED_STUB)
				) {
					// Remove system-reminder blocks from the content
					const processedContent = content.content.replace(
						/<system-reminder>[\s\S]*?<\/system-reminder>/g,
						''
					);

					// Extract the actual file content from the tool result
					// Tool results for text files contain line numbers, we need to strip those
					const fileContent = processedContent
						.split('\n')
						.map(stripLineNumberPrefix)
						.join('\n')
						.trim();

					// Cache the file content with the message timestamp
					if (message.timestamp) {
						const timestamp = new Date(
							message.timestamp as string | number
						).getTime();
						cache.set(readFilePath, {
							content: fileContent,
							timestamp,
							offset: undefined,
							limit: undefined
						});
					}
				}

				// Handle Write tool results - use content from the tool input
				const writeToolData = fileWriteToolUseIds.get(
					content.tool_use_id
				);
				if (writeToolData && message.timestamp) {
					const timestamp = new Date(
						message.timestamp as string | number
					).getTime();
					cache.set(writeToolData.filePath, {
						content: writeToolData.content,
						timestamp,
						offset: undefined,
						limit: undefined
					});
				}

				// Handle Edit tool results — post-edit content isn't in the
				// tool_use input (only old_string/new_string) nor fully in the
				// result (only a snippet). Read from disk now, using actual mtime
				// so staleness checks pass on the next turn.
				//
				// No dedup: processing every Edit preserves last-wins semantics
				// when Read/Write interleave (Edit→Read→Edit).
				const editFilePath = fileEditToolUseIds.get(
					content.tool_use_id
				);
				if (editFilePath && content.is_error !== true) {
					try {
						const { content: diskContent } =
							readFileSyncWithMetadata(editFilePath);
						cache.set(editFilePath, {
							content: diskContent,
							timestamp: getFileModificationTime(editFilePath),
							offset: undefined,
							limit: undefined
						});
					} catch (e: unknown) {
						if (!isFsInaccessible(e)) {
							throw e;
						}
						// File deleted or inaccessible since the Edit — skip
					}
				}
			}
		}
	}

	return cache;
}
