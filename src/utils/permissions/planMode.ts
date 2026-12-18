import type { AgentId } from '../../types/ids.js';
import { getPlanFilePath } from '../plans.js';
import { expandPath } from '../path.js';
import { getPathsForPermissionCheck } from '../file.js';

// Bash currently reports all commands as read-only. Limit planning to known tools.
const planTools = new Set([
	'Glob',
	'Grep',
	'Read',
	'Write',
	'Edit',
	'AskUserQuestion',
	'ExitPlanMode'
]);

export function isPlanTool(name: string): boolean {
	return planTools.has(name);
}

export function isPlanFile(path: unknown, agentId?: AgentId): boolean {
	if (typeof path !== 'string') return false;
	const expected = getPlanFilePath(agentId);
	return (
		expandPath(path) === expected &&
		getPathsForPermissionCheck(expected).every(
			p => expandPath(p) === expected
		)
	);
}
