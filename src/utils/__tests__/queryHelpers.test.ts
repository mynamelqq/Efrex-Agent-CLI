import { afterAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Message } from '../../package/message.js';
import { FILE_EDIT_TOOL_NAME } from '../../tools/FileEditTool/constants.js';
import {
	FILE_READ_TOOL_NAME,
	FILE_UNCHANGED_STUB
} from '../../tools/FileReadTool/prompt.js';
import { FILE_WRITE_TOOL_NAME } from '../../tools/FileWriteTool/prompt.js';
import { getFileModificationTime, stripLineNumberPrefix } from '../file.js';
import {
	createFileStateCacheWithSizeLimit,
	mergeFileStateCaches,
	READ_FILE_STATE_CACHE_SIZE
} from '../fileStateCache.js';
import { extractReadFilesFromMessages } from '../queryHelpers.js';

function assistantToolUse(
	id: string,
	name: string,
	input: Record<string, unknown>
): Message {
	return {
		type: 'assistant',
		uuid: randomUUID(),
		message: {
			id: `msg_${id}`,
			type: 'message',
			role: 'assistant',
			model: 'test',
			stop_reason: 'tool_use',
			stop_sequence: null,
			usage: { input_tokens: 1, output_tokens: 1 },
			content: [{ type: 'tool_use', id, name, input }]
		}
	} as unknown as Message;
}

function userToolResult(
	toolUseId: string,
	content: string,
	timestamp: string,
	isError?: boolean
): Message {
	return {
		type: 'user',
		uuid: randomUUID(),
		timestamp,
		message: {
			role: 'user',
			content: [
				{
					type: 'tool_result',
					tool_use_id: toolUseId,
					content,
					...(isError !== undefined ? { is_error: isError } : {})
				}
			]
		}
	} as unknown as Message;
}

describe('stripLineNumberPrefix', () => {
	test('strips tab-separated and arrow-separated line numbers', () => {
		expect(stripLineNumberPrefix('1\tconst a = 1;')).toBe('const a = 1;');
		expect(stripLineNumberPrefix('   12→const b = 2;')).toBe(
			'const b = 2;'
		);
		expect(stripLineNumberPrefix('plain line')).toBe('plain line');
	});
});

describe('extractReadFilesFromMessages', () => {
	const tempDir = mkdtempSync(join(tmpdir(), 'chatui-read-state-'));

	afterAll(() => {
		rmSync(tempDir, { recursive: true, force: true });
	});

	test('extracts full Read results, strips line numbers and system-reminder blocks', () => {
		const ts = '2026-05-01T10:00:00.000Z';
		const messages: Message[] = [
			assistantToolUse('r1', FILE_READ_TOOL_NAME, {
				file_path: 'src/demo.ts'
			}),
			userToolResult(
				'r1',
				'1\tline one\n2\tline two\n<system-reminder>note</system-reminder>',
				ts
			)
		];

		const cache = extractReadFilesFromMessages(
			messages,
			tempDir,
			READ_FILE_STATE_CACHE_SIZE
		);
		const entry = cache.get(join(tempDir, 'src/demo.ts'));

		expect(entry).toEqual({
			content: 'line one\nline two',
			timestamp: new Date(ts).getTime(),
			offset: undefined,
			limit: undefined
		});
	});

	test('skips ranged Read calls with offset or limit', () => {
		const ts = '2026-05-01T10:01:00.000Z';
		const messages: Message[] = [
			assistantToolUse('r-offset', FILE_READ_TOOL_NAME, {
				file_path: 'partial1.ts',
				offset: 10
			}),
			userToolResult('r-offset', '10\tpart', ts),
			assistantToolUse('r-limit', FILE_READ_TOOL_NAME, {
				file_path: 'partial2.ts',
				limit: 5
			}),
			userToolResult('r-limit', '1\tpart', ts)
		];

		const cache = extractReadFilesFromMessages(messages, tempDir);
		expect(cache.size).toBe(0);
	});

	test('ignores FILE_UNCHANGED_STUB so it does not overwrite earlier Read content', () => {
		const ts1 = '2026-05-01T10:00:00.000Z';
		const ts2 = '2026-05-01T10:05:00.000Z';
		const messages: Message[] = [
			assistantToolUse('r1', FILE_READ_TOOL_NAME, {
				file_path: 'same.ts'
			}),
			userToolResult('r1', '1\tactual content', ts1),
			assistantToolUse('r2', FILE_READ_TOOL_NAME, {
				file_path: 'same.ts'
			}),
			userToolResult('r2', FILE_UNCHANGED_STUB, ts2)
		];

		const cache = extractReadFilesFromMessages(messages, tempDir);
		const entry = cache.get(join(tempDir, 'same.ts'));
		expect(entry?.content).toBe('actual content');
		expect(entry?.timestamp).toBe(new Date(ts1).getTime());
	});

	test('extracts Write tool content (including coerced non-string content)', () => {
		const ts = '2026-05-01T10:02:00.000Z';
		const messages: Message[] = [
			assistantToolUse('w1', FILE_WRITE_TOOL_NAME, {
				file_path: 'out.txt',
				content: 'hello world'
			}),
			userToolResult('w1', 'ok', ts),
			assistantToolUse('w2', FILE_WRITE_TOOL_NAME, {
				file_path: 'data.json',
				content: { a: 1 }
			}),
			userToolResult('w2', 'ok', ts)
		];

		const cache = extractReadFilesFromMessages(messages, tempDir);
		expect(cache.get(join(tempDir, 'out.txt'))?.content).toBe(
			'hello world'
		);
		expect(cache.get(join(tempDir, 'data.json'))?.content).toBe('{"a":1}');
	});

	test('extracts Edit tool state from disk mtime and content, skipping errors and missing files', () => {
		const editedPath = join(tempDir, 'edited.ts');
		writeFileSync(editedPath, 'export const v = 2;\n', 'utf8');
		const mtime = getFileModificationTime(editedPath);

		const ts = '2026-05-01T10:03:00.000Z';
		const messages: Message[] = [
			assistantToolUse('e1', FILE_EDIT_TOOL_NAME, {
				file_path: editedPath
			}),
			userToolResult('e1', 'updated', ts),
			assistantToolUse('e-err', FILE_EDIT_TOOL_NAME, {
				file_path: editedPath
			}),
			userToolResult('e-err', 'failed', ts, true),
			assistantToolUse('e-missing', FILE_EDIT_TOOL_NAME, {
				file_path: join(tempDir, 'does-not-exist.ts')
			}),
			userToolResult('e-missing', 'updated', ts)
		];

		const cache = extractReadFilesFromMessages(messages, tempDir);
		expect(cache.get(editedPath)).toEqual({
			content: 'export const v = 2;\n',
			timestamp: mtime,
			offset: undefined,
			limit: undefined
		});
		expect(cache.has(join(tempDir, 'does-not-exist.ts'))).toBe(false);
	});

	test('merges extracted cache with existing cache keeping newer timestamps', () => {
		const filePath = join(tempDir, 'merged.ts');
		const existing = createFileStateCacheWithSizeLimit(
			READ_FILE_STATE_CACHE_SIZE
		);
		existing.set(filePath, {
			content: 'newer',
			timestamp: 2000,
			offset: undefined,
			limit: undefined
		});

		const extracted = extractReadFilesFromMessages(
			[
				assistantToolUse('r1', FILE_READ_TOOL_NAME, {
					file_path: filePath
				}),
				userToolResult('r1', '1\tolder', new Date(1000).toISOString())
			],
			tempDir,
			READ_FILE_STATE_CACHE_SIZE
		);

		const merged = mergeFileStateCaches(existing, extracted);
		expect(merged.get(filePath)?.content).toBe('newer');
		expect(merged.get(filePath)?.timestamp).toBe(2000);
	});
});
