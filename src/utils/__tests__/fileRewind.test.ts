import { afterEach, beforeEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { call } from '../../commands/rewind/rewind.js';
import { render } from '../../ink.js';
import type { LocalJSXCommandContext } from '../../types/command.js';
import { createUserMessage, textForResubmit } from '../messages.js';
import { getOriginalCwd, setOriginalCwd } from '../../bootstrap/state.js';
import {
	fileHistoryRestoreStateFromLog,
	fileHistoryMakeSnapshot,
	fileHistoryTrackEdit,
	type FileHistoryState,
	resolveBackupPath,
	type FileHistorySnapshot
} from '../fileHistory.js';
import { fileHistoryRewind, previewFileRewind } from '../fileRewind.js';
import { loadMessagesFromJsonlPath } from '../conservationRecovery.js';
import {
	flushSessionStorage,
	getTranscriptPath,
	resetSessionFilePointer
} from '../sessionStorage.js';

const original = getOriginalCwd();
const config = process.env.Efrex_CONFIG_DIR;
let root: string;
const first = randomUUID();
const second = randomUUID();
const name = '0123456789abcdef@v1';
const backup = { backupFileName: name, version: 1, backupTime: new Date() };
const absent = { ...backup, backupFileName: null };
const history: FileHistorySnapshot[] = [
	{ messageId: first, timestamp: new Date(), trackedFileBackups: { a: backup } },
	{ messageId: second, timestamp: new Date(), trackedFileBackups: { b: absent } }
];

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'rewind-'));
	setOriginalCwd(root);
	process.env.Efrex_CONFIG_DIR = join(root, '.config');
	await mkdir(dirname(resolveBackupPath(name)), { recursive: true });
});

afterEach(async () => {
	setOriginalCwd(original);
	if (config === undefined) delete process.env.Efrex_CONFIG_DIR;
	else process.env.Efrex_CONFIG_DIR = config;
	await rm(root, { recursive: true, force: true });
});

test('resume merges assistant updates by checkpoint and revives dates', async () => {
	const sessionId = randomUUID();
	const uuid = randomUUID();
	const path = join(root, 'session.jsonl');
	const fields = { sessionId, cwd: root, timestamp: new Date(), isSidechain: false };
	const marker = { type: 'file-history-snapshot', messageId: first };
	const entries = [
		{ ...fields, uuid: first, type: 'user', parentUuid: null, message: { role: 'user', content: 'edit' } },
		{ ...marker, snapshot: { ...history[0], trackedFileBackups: {} }, isSnapshotUpdate: false },
		{ ...fields, uuid, type: 'assistant', parentUuid: first, message: { role: 'assistant', content: [] } },
		{ ...marker, messageId: uuid, snapshot: history[0], isSnapshotUpdate: true }
	];
	await writeFile(path, entries.map(e => JSON.stringify(e)).join('\n') + '\n');
	const log = await loadMessagesFromJsonlPath(path);
	const state = fileHistoryRestoreStateFromLog(log.fileHistorySnapshots);
	expect(state.snapshots).toEqual([history[0]]);
	expect(state.snapshotSequence).toBe(1);
	expect(state.trackedFiles).toEqual(new Set(['a']));
});

test('rebuild unions paths, normalizes old absolute keys and isolates sessions', () => {
	const state = fileHistoryRestoreStateFromLog([
		{ ...history[0]!, trackedFileBackups: { [join(root, 'a')]: backup } },
		history[1]!
	]);
	expect([...state.trackedFiles]).toEqual(['a', 'b']);
	expect(fileHistoryRestoreStateFromLog().trackedFiles.size).toBe(0);
	expect(fileHistoryRestoreStateFromLog(history, dirname(root)).snapshots).toHaveLength(0);
	expect(fileHistoryRestoreStateFromLog(Array(101).fill(history[0])).snapshots).toHaveLength(100);
});

test('restores bytes and removes later additions only after confirmation', async () => {
	const state = fileHistoryRestoreStateFromLog(history);
	await writeFile(resolveBackupPath(name), Buffer.from([255]));
	await writeFile(join(root, 'a'), Buffer.from([254]));
	await writeFile(join(root, 'b'), 'added');
	const plan = await previewFileRewind(state, first);
	expect(plan.changes.map(c => c.action)).toEqual(['Overwrite', 'Delete']);
	expect(await readFile(join(root, 'b'), 'utf8')).toBe('added');
	expect(await fileHistoryRewind(state, plan)).toBe(2);
	expect(await readFile(join(root, 'a'))).toEqual(Buffer.from([255]));
	expect((await previewFileRewind(state, first)).changes).toHaveLength(0);
});

test('missing backups and stale previews prevent writes', async () => {
	const state = fileHistoryRestoreStateFromLog(history);
	await expect(previewFileRewind(state, first)).rejects.toThrow('Missing backup');
	await writeFile(resolveBackupPath(name), 'original');
	const plan = await previewFileRewind(state, first);
	expect(plan.changes[0]?.action).toBe('Restore');
	await writeFile(join(root, 'a'), 'manual edit');
	await expect(fileHistoryRewind(state, plan)).rejects.toThrow('changed');
	expect(await readFile(join(root, 'a'), 'utf8')).toBe('manual edit');
});

test('real edits preserve both versions across rewind and the next turn', async () => {
	expect(getTranscriptPath().startsWith(root)).toBe(true);
	await resetSessionFilePointer();
	let state = fileHistoryRestoreStateFromLog();
	const update = (fn: (prev: FileHistoryState) => FileHistoryState) => {
		state = fn(state);
	};
	const path = join(root, 'count.txt');
	try {
		await writeFile(path, '0');
		await fileHistoryMakeSnapshot(update, first);
		await fileHistoryTrackEdit(update, path, randomUUID());
		await writeFile(path, '1');
		await fileHistoryMakeSnapshot(update, second);
		await writeFile(path, '2');
		state = fileHistoryRestoreStateFromLog(JSON.parse(JSON.stringify(state.snapshots)));
		await fileHistoryRewind(state, await previewFileRewind(state, first));
		expect(await readFile(path, 'utf8')).toBe('0');
		await fileHistoryMakeSnapshot(update, randomUUID());
		await fileHistoryRewind(state, await previewFileRewind(state, second));
		expect(await readFile(path, 'utf8')).toBe('1');
	} finally {
		await flushSessionStorage();
		await resetSessionFilePointer();
	}
});

test('invalid backup paths cannot turn an overwrite into a later deletion', () => {
	const corrupt = { ...backup, backupFileName: '../another-session' };
	const state = fileHistoryRestoreStateFromLog([
		{ ...history[0]!, trackedFileBackups: { a: corrupt } },
		{ ...history[1]!, trackedFileBackups: { a: absent } }
	]);
	expect(state.snapshots).toHaveLength(0);
	expect(() => resolveBackupPath(corrupt.backupFileName)).toThrow('Invalid');
});

for (const [label, arrows, code, conversation] of [
	['both', 0, true, true],
	['conversation', 1, false, true],
	['code', 2, true, false],
	['never mind', 3, false, false],
	['conversation without a checkpoint', 0, false, true]
] as const) {
	test(`rewind menu: ${label}`, async () => {
		const stdin = Object.assign(new PassThrough(), {
			isTTY: true, setRawMode() {}, ref() {}, unref() {}
		});
		const stdout = Object.assign(new PassThrough(), {
			isTTY: true, columns: 56, rows: 10
		});
		let output = '';
		stdout.on('data', chunk => { output += chunk; });
		const message = createUserMessage({ content: 'edit\nthis file' });
		const path = join(root, 'a');
		await writeFile(path, 'edited');
		await writeFile(resolveBackupPath(name), 'original');
		const state = fileHistoryRestoreStateFromLog(
			label === 'conversation without a checkpoint'
				? []
				: [{ ...history[0]!, messageId: message.uuid }]
		);
		let draft: string | undefined;
		let display: string | undefined;
		const context = {
			messages: [message],
			getAppState: () => ({ fileHistory: state }),
			readFileState: new Map(),
			restoreConversation(selected: typeof message) {
				draft = textForResubmit(selected)?.text;
			}
		} as unknown as LocalJSXCommandContext;
		const view = await call((_, options) => {
			display = options?.display;
		}, context, '');
		const app = await render(view, {
			stdin: stdin as unknown as NodeJS.ReadStream,
			stdout: stdout as unknown as NodeJS.WriteStream,
			patchConsole: false
		});
		try {
			await Bun.sleep(80);
			stdin.write('\r');
			await Bun.sleep(100);
			for (let i = 0; i < arrows; i++) {
				stdin.write('\x1b[B');
				await Bun.sleep(40);
			}
			stdin.write('\r');
			for (let i = 0; i < 50 && !display; i++) await Bun.sleep(20);
			expect(display).toBe('skip');
			expect(draft).toBe(conversation ? 'edit\nthis file' : undefined);
			expect(await readFile(path, 'utf8')).toBe(code ? 'original' : 'edited');
			expect(output).not.toContain('\x1b[2J');
		} finally {
			app.unmount();
			app.cleanup();
		}
	});
}
