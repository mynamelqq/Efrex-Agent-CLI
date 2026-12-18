import { spawn } from 'node:child_process';
import type { LocalJSXCommandCall } from '../../types/command.js';
import { getPlan, getPlanFilePath } from '../../utils/plans.js';
import { applyPermissionUpdate } from '../../utils/permissions/permissions.js';

export const call: LocalJSXCommandCall = async (onDone, context, args) => {
	const description = args.trim();
	const entering =
		context.getAppState().toolPermissionContext.mode !== 'plan';
	if (entering) {
		context.setAppState(prev => ({
			...prev,
			toolPermissionContext: applyPermissionUpdate(
				prev.toolPermissionContext,
				{
					type: 'setMode',
					mode: 'plan',
					destination: 'session'
				}
			)
		}));
	}

	const path = getPlanFilePath();
	if (description && description !== 'open') {
		onDone('Plan mode enabled', { shouldQuery: true });
	} else if (entering && !description) {//如果没有描述 
		onDone('Plan mode enabled · ' + path);
	} else {//如果是Open
		const plan = getPlan();
		if (!plan?.trim()) {//如果还没有计划
			onDone('Plan mode active. No plan written yet.');
		} else if (description === 'open') {//用编辑器打开会话md文件
			const windows = process.platform === 'win32';
			const editor = windows
				? 'notepad.exe'
				: process.platform === 'darwin'
					? 'open'
					: 'xdg-open';
			const child = spawn(
				editor,
				process.platform === 'darwin' ? ['-t', path] : [path],
				{
					detached: true,
					stdio: 'ignore',
					shell: false
				}
			);
			child.once('error', error =>
				onDone('Could not open plan: ' + error.message)
			);
			child.once('spawn', () => {
				child.unref();
				onDone('Opened plan · ' + path);
			});
		} else {
			onDone(path + '\n\n' + plan);
		}
	}
	return null;
};
