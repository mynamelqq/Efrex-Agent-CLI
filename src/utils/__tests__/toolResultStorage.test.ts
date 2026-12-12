import { afterAll, describe, expect, mock, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { UserMessage } from '../../package/message.js';
import type { ContentReplacementRecord } from '../toolResultStorage.js';

// mock.module 会影响同一测试进程的其他文件，因此在独立进程内运行生命周期用例。
if (process.env.CHATUI_REPLACEMENT_TEST_CHILD === '1') {
	await registerLifecycleTests();
} else {
	test('isolated content replacement lifecycle', async () => {
		const child = Bun.spawn([process.execPath, 'test', import.meta.path], {
			cwd: process.cwd(),
			env: { ...process.env, CHATUI_REPLACEMENT_TEST_CHILD: '1' },
			stdout: 'pipe',
			stderr: 'pipe'
		});
		const [exitCode, stdout, stderr] = await Promise.all([
			child.exited,
			new Response(child.stdout).text(),
			new Response(child.stderr).text()
		]);
		if (exitCode !== 0) throw new Error(`${stdout}\n${stderr}`);
		expect(exitCode).toBe(0);
	}, 15_000);
}

async function registerLifecycleTests() {
	// 隔离日志和会话路径的副作用，预算算法与文件读写使用真实实现。
	const resultDir = await mkdtemp(join(tmpdir(), 'chatui-replacement-'));
	let outputDir = resultDir;
	mock.module('../sessionStorage.js', () => ({
		getToolResultsDir: () => outputDir
	}));
	mock.module('../debug.js', () => ({ logForDebugging: () => {} }));
	mock.module('../log.js', () => ({ logError: () => {} }));

	const {
		applyToolResultBudget,
		createContentReplacementState,
		provisionContentReplacementState,
		reconstructContentReplacementState
	} = await import('../toolResultStorage.js');

	afterAll(async () => {
		await rm(resultDir, { recursive: true, force: true });
	});

	function toolResult(id: string, content: string): UserMessage {
		return {
			type: 'user',
			uuid: randomUUID(),
			timestamp: new Date().toISOString(),
			message: {
				role: 'user',
				content: [{ type: 'tool_result', tool_use_id: id, content }]
			}
		};
	}

	function resultContent(message: UserMessage | undefined): unknown {
		const content = message?.message.content;
		if (!Array.isArray(content)) throw new Error('Expected content blocks');
		const block = content.find(block => block.type === 'tool_result');
		if (!block || block.type !== 'tool_result')
			throw new Error('Expected tool result');
		return block.content;
	}

	describe('tool result replacement lifecycle', () => {
		test('persists oversized results once and replays the same preview after resume', async () => {
			const id = randomUUID();
			const original = 'large output\n'.repeat(20_000);
			const messages = [toolResult(id, original)];
			const state = createContentReplacementState();
			const records: ContentReplacementRecord[] = [];
			const first = await applyToolResultBudget(messages, state, batch =>
				records.push(...batch)
			);
			expect(records).toHaveLength(1);
			const preview = records[0]!.replacement;
			expect(preview.startsWith('<persisted-output>')).toBe(true);
			expect(resultContent(first[0] as UserMessage)).toBe(preview);
			expect(resultContent(messages[0])).toBe(original);
			expect(await readFile(join(resultDir, `${id}.txt`), 'utf8')).toBe(
				original
			);

			await applyToolResultBudget(messages, state, batch =>
				records.push(...batch)
			);
			expect(records).toHaveLength(1);
			const restored = provisionContentReplacementState(
				messages,
				JSON.parse(JSON.stringify(records))
			);
			const replay = await applyToolResultBudget(
				messages,
				restored,
				() => {
					throw new Error('Replaying must not create a new record');
				}
			);
			expect(resultContent(replay[0] as UserMessage)).toBe(preview);
		});

		test('restored results without records are frozen, not replaced again', async () => {
			const id = randomUUID();
			const messages = [toolResult(id, 'x'.repeat(210_000))];
			const state = reconstructContentReplacementState(messages, []);
			expect(state.seenIds.has(id)).toBe(true);
			expect(await applyToolResultBudget(messages, state)).toBe(messages);
			expect(state.replacements.size).toBe(0);
		});

		test('switching sessions rebuilds only the target mappings and ignores stale records', () => {
			const source = reconstructContentReplacementState(
				[toolResult('source', 'original')],
				[
					{
						kind: 'tool-result',
						toolUseId: 'source',
						replacement: 'source preview'
					}
				]
			);
			const target = reconstructContentReplacementState(
				[toolResult('target', 'original')],
				[
					{
						kind: 'tool-result',
						toolUseId: 'target',
						replacement: 'target preview'
					},
					{
						kind: 'tool-result',
						toolUseId: 'removed',
						replacement: 'stale preview'
					}
				]
			);
			expect(target.replacements.get('target')).toBe('target preview');
			expect(target.seenIds.has('source')).toBe(false);
			expect(target.replacements.has('removed')).toBe(false);
			expect(source.replacements.get('source')).toBe('source preview');
		});

		test('new sessions start empty and under-budget results produce no records', async () => {
			const state = provisionContentReplacementState();
			expect(state?.seenIds.size).toBe(0);
			const messages = [toolResult('small', 'small output')];
			const records: ContentReplacementRecord[] = [];
			expect(
				await applyToolResultBudget(messages, state, batch =>
					records.push(...batch)
				)
			).toBe(messages);
			expect(records).toHaveLength(0);
			expect(state?.seenIds.has('small')).toBe(true);
		});

		test('write failure leaves the original result frozen without a record', async () => {
			const blocker = join(resultDir, 'not-a-directory');
			await writeFile(blocker, 'block directory creation');
			outputDir = blocker;
			try {
				const id = randomUUID();
				const messages = [toolResult(id, 'x'.repeat(210_000))];
				const state = createContentReplacementState();
				const records: ContentReplacementRecord[] = [];
				expect(
					await applyToolResultBudget(messages, state, batch =>
						records.push(...batch)
					)
				).toBe(messages);
				expect(records).toHaveLength(0);
				expect(state.seenIds.has(id)).toBe(true);
				expect(state.replacements.has(id)).toBe(false);
			} finally {
				outputDir = resultDir;
			}
		});
	});
}
