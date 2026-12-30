import { expect, test } from 'bun:test';
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { PassThrough } from 'node:stream';
import { render } from '../../../ink.js';
import {
	getEmptyToolPermissionContext,
	type ToolUseContext
} from '../../../Tool.js';
import { getAllBaseTools } from '../../../tools.js';
import {
	PermissionRequest,
	type PermissionRequestProps
} from '../../../components/permissions/PermissionRequest.js';
import { cyclePermissionMode } from '../getNextPermissionMode.js';
import { resetSessionBypass } from '../permissionSetup.js';
import { hasPermissionsToUseTool } from '../permissions.js';
import { getPlanModeAttachments } from '../../attachments.js';
import { normalizeMessagesForAPI } from '../../api.js';
import { createAttachmentMessage } from '../../messages.js';
import {
	getPlan,
	getPlansDirectory,
	getPlanFilePath,
	clearPlanSlug,
	copyPlanForFork,
	copyPlanForResume,
	getPlanSlug
} from '../../plans.js';
import { asSessionId } from '../../../types/ids.js';
import { call as planCommand } from '../../../commands/plan/plan.js';

test('Shift+Tab saves the previous mode and gates bypass', () => {
	const initial = getEmptyToolPermissionContext();
	expect(cyclePermissionMode(initial).nextMode).toBe('acceptEdits');
	const { context, nextMode } = cyclePermissionMode({
		...initial,
		mode: 'acceptEdits'
	});
	expect(nextMode).toBe('plan');
	expect(context.prePlanMode).toBe('acceptEdits');
	const exit = cyclePermissionMode({
		...context,
		mode: 'plan',
		isBypassPermissionsModeAvailable: false
	});
	expect(exit.nextMode).toBe('default');
	expect(exit.context.prePlanMode).toBeUndefined();
});

test('plan entry, file scope, review, stale plan and approval', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'efrex-plan-'));
	const cache = getPlansDirectory.cache;
	const previous = cache.get(undefined);
	cache.set(undefined, dir);
	clearPlanSlug();
	const file = getPlanFilePath();
	expect(file.startsWith(dir)).toBe(true);
	const tools = getAllBaseTools();
	const tool = (name: string) => tools.find(t => t.name === name)!;
	let state = { toolPermissionContext: getEmptyToolPermissionContext() };
	const context = {
		getAppState: () => state,
		setAppState: (update: (s: typeof state) => typeof state) => {
			state = update(state);
		},
		abortController: new AbortController(),
		readFileState: new Map(),
		options: { tools }
	} as unknown as ToolUseContext;
	const permission = async (
		name: string,
		input: Record<string, unknown> = {}
	) =>
		(
			await hasPermissionsToUseTool(
				tool(name),
				input,
				context,
				{} as never,
				'test'
			)
		).behavior;
	const call = (name: string, input: Record<string, unknown> = {}) =>
		tool(name).call(input, context, hasPermissionsToUseTool, {} as never);
	try {
		expect(await permission('EnterPlanMode')).toBe('ask');
		await call('EnterPlanMode');
		expect(state.toolPermissionContext.mode).toBe('plan');
		const source = join(process.cwd(), 'src', 'query.ts');
		expect(await permission('Read', { file_path: source })).toBe('allow');
		expect(await permission('Glob', { pattern: 'src/**/*.ts' })).toBe('allow');
		expect(await permission('Grep', { pattern: 'query' })).toBe('allow');
		expect(
			await permission('Edit', {
				file_path: source,
				old_string: 'query',
				new_string: 'changed'
			})
		).toBe('deny');
		const reminders = normalizeMessagesForAPI(
			getPlanModeAttachments(context).map(createAttachmentMessage)
		);
		expect(reminders.map(m => m.type)).toEqual(['user']);
		expect(JSON.stringify(reminders[0]!.message.content)).toContain(
			'ExitPlanMode'
		);
		const content = Array.from(
			{ length: 20 },
			(_, i) => 'Step ' + (i + 1)
		).join('\n');
		const input = { file_path: file, content };
		expect(await permission('Bash', { command: 'echo test' })).toBe('deny');
		expect(
			await permission('Write', { ...input, file_path: file + '.other' })
		).toBe('deny');
		expect(await permission('Write', input)).toBe('allow');
		await call('Write', input);
		expect(getPlan()).toBe(content);
		expect(await permission('Read', { file_path: file })).toBe('allow');
		expect(await permission('ExitPlanMode')).toBe('ask');
		expect(
			tool('ExitPlanMode').inputSchema.parse({
				plan: content,
				planFilePath: file,
				approvalMode: 'bypassPermissions'
			})
		).toEqual({});

		const stdin = Object.assign(new PassThrough(), {
			isTTY: true,
			setRawMode() {},
			ref() {},
			unref() {}
		});
		const stdout = Object.assign(new PassThrough(), {
			isTTY: true,
			columns: 52,
			rows: 12
		});
		let output = '';
		stdout.on('data', chunk => {
			output += chunk.toString().replaceAll('\x1b[1C', ' ');
		});
		let approved: Record<string, unknown> | undefined;
		let trusted: Record<string, unknown> | undefined;
		let rejected = '';
		let closed = false;
		const props = {
			toolUseContext: context,
			verbose: false,
			onDone: () => {
				closed = true;
			},
			onReject: () => {},
			toolUseConfirm: {
				tool: tool('ExitPlanMode'),
				input: {},
				onUserInteraction() {},
				onReject(value: string) {
					rejected = value;
				},
				onAllow(value: Record<string, unknown>) {
					if (value.approvalMode === 'bypassPermissions') trusted = value;
					else approved = value;
				}
			}
		} as unknown as PermissionRequestProps;
		const app = await render(createElement(PermissionRequest, props), {
			stdin: stdin as unknown as NodeJS.ReadStream,
			stdout: stdout as unknown as NodeJS.WriteStream,
			patchConsole: false
		});
		try {
			await Bun.sleep(80);
			expect(output).toContain('Ready to code?');
			expect(output).toContain('信任本次会话');
			stdin.write('\x1b[C');
			await Bun.sleep(80);
			expect(output).toMatch(/3[ –]4/);
			stdin.write('2');
			await Bun.sleep(80);
			expect(approved?.plan).toBe(content);
			expect(output).toContain('Applying...');
			expect(closed).toBe(false);
			app.rerender(
				createElement(PermissionRequest, {
					...props,
					planResultReady: true
				})
			);
			await Bun.sleep(80);
			expect(closed).toBe(true);
			app.rerender(
				createElement(PermissionRequest, { ...props, key: 'revision' })
			);
			await Bun.sleep(80);
			stdin.write('\t');
			await Bun.sleep(80);
			stdin.write('add tests');
			await Bun.sleep(80);
			stdin.write('\r');
			await Bun.sleep(80);
			expect(rejected).toContain('add tests');
			app.rerender(createElement(PermissionRequest, { ...props, key: 'decline' }));
			await Bun.sleep(80);
			stdin.write('3');
			await Bun.sleep(80);
			expect(rejected).toContain('ask what to revise');
			expect(trusted).toBeUndefined();
			const enterProps = {
				...props,
				key: 'enter',
				toolUseConfirm: {
					...props.toolUseConfirm,
					tool: tool('EnterPlanMode')
				}
			};
			app.rerender(createElement(PermissionRequest, enterProps));
			await Bun.sleep(80);
			expect(output).toContain('Enter plan mode?');
			app.rerender(createElement(PermissionRequest, { ...props, key: 'review' }));
			await Bun.sleep(80);
			stdin.write('4');
			await Bun.sleep(80);
			expect(trusted?.plan).toBe(content);
			expect(state.toolPermissionContext.mode).toBe('plan');
			expect(output).not.toContain('\x1b[2J');
		} finally {
			app.unmount();
			app.cleanup();
		}
		writeFileSync(file, 'changed');
		await expect(call('ExitPlanMode', trusted)).rejects.toThrow('changed');
		await expect(call('ExitPlanMode', approved)).rejects.toThrow('changed');
		expect(state.toolPermissionContext.mode).toBe('plan');
		writeFileSync(file, content);
		await call('ExitPlanMode', approved);
		expect(state.toolPermissionContext.mode).toBe('acceptEdits');
		expect(getPlanModeAttachments(context)[0]?.type).toBe('plan_mode_exit');
		expect(getPlanModeAttachments(context)).toEqual([]);
		let query = false;
		await planCommand(
			(_, opts) => {
				query = !!opts?.shouldQuery;
			},
			context as never,
			'build a feature'
		);
		expect(query).toBe(true);
		expect(state.toolPermissionContext.mode).toBe('plan');
		state.toolPermissionContext = {
			...state.toolPermissionContext,
			isBypassPermissionsModeAvailable: false
		};
		await expect(call('ExitPlanMode', trusted)).rejects.toThrow('unavailable');
		expect(state.toolPermissionContext.mode).toBe('plan');
		state.toolPermissionContext = {
			...state.toolPermissionContext,
			isBypassPermissionsModeAvailable: true
		};
		await call('ExitPlanMode', trusted);
		expect(state.toolPermissionContext.mode).toBe('bypassPermissions');
		expect(state.toolPermissionContext.prePlanMode).toBeUndefined();
		expect(await permission('Bash', { command: 'echo test' })).toBe('allow');
		expect(resetSessionBypass(state.toolPermissionContext).mode).toBe('default');
		const log = { messages: [{ slug: getPlanSlug() } as never] };
		clearPlanSlug();
		expect(await copyPlanForResume(log)).toBe(true);
		expect(getPlanFilePath()).toBe(file);
		const fork = asSessionId('plan-test-fork');
		expect(await copyPlanForFork(log, fork)).toBe(true);
		const forkPath = join(dir, getPlanSlug(fork) + '.md');
		expect(forkPath).not.toBe(file);
		unlinkSync(forkPath);
		clearPlanSlug(fork);
	} finally {
		if (getPlan() !== null) unlinkSync(file);
		rmdirSync(dir);
		clearPlanSlug();
		cache.delete(undefined);
		if (previous) cache.set(undefined, previous);
	}
});
