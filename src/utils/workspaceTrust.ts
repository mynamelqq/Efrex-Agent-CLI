import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function trustPath() {
	const name = process.cwd().replace(/:/g, '').replace(/\\/g, '--');
	return join(homedir(), '.efrex', 'projects', name);
}

export function isWorkspaceTrusted() {
	return existsSync(trustPath());
}

export function trustWorkspace() {
	mkdirSync(trustPath(), { recursive: true });
}
