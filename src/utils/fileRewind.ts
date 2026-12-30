import { createHash, randomUUID, type UUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, rename, unlink } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { getOriginalCwd, getSessionId } from '../bootstrap/state.js';
import { isENOENT } from './errors.js';
import {
	type FileHistoryBackup,
	type FileHistoryState,
	isProjectPath,
	resolveBackupPath
} from './fileHistory.js';

async function fingerprint(path: string) {
	const info = await lstat(path).catch(error => {
		if (isENOENT(error)) return null;
		throw error;
	});
	if (!info) return null;
	if (!info.isFile() || info.nlink > 1) {
		throw new Error(`Cannot rewind links or special files: ${path}`);
	}
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(path)) hash.update(chunk);
	return { digest: hash.digest('hex'), mode: info.mode };
}

async function checkParents(root: string, key: string) {
	let parent = root;
	for (const part of key.split(sep).slice(0, -1)) {
		parent = join(parent, part);
		try {
			if (!(await lstat(parent)).isDirectory()) {
				throw new Error(`Unsafe parent directory: ${parent}`);
			}
		} catch (error) {
			if (isENOENT(error)) return;
			throw error;
		}
	}
}

export async function previewFileRewind(state: FileHistoryState, id: UUID) {
	const index = state.snapshots.findIndex(s => s.messageId === id);
	if (index < 0) throw new Error('Checkpoint unavailable');
	const root = getOriginalCwd();
	const session = getSessionId();
	const targets = new Map<string, FileHistoryBackup>();
	// Files first edited later use their earliest pre-edit version, including null.
	for (const snapshot of state.snapshots.slice(index)) {
		if (snapshot.projectRoot && relative(root, snapshot.projectRoot)) {
			throw new Error('Checkpoint belongs to another project');
		}
		for (const [key, backup] of Object.entries(snapshot.trackedFileBackups)) {
			const path = relative(root, resolve(root, key));
			if (!isProjectPath(path)) continue;
			if (!targets.has(path)) targets.set(path, backup);
		}
	}
	const changes = [];
	for (const [key, backup] of targets) {
		await checkParents(root, key);
		const path = join(root, key);
		const before = await fingerprint(path);
		const source = backup.backupFileName === null
			? null
			: resolveBackupPath(backup.backupFileName, session);
		const after = source ? await fingerprint(source) : null;
		if (source && !after) throw new Error(`Missing backup for ${key}`);
		if (before?.digest === after?.digest && before?.mode === after?.mode) continue;
		const action = !after ? 'Delete' : before ? 'Overwrite' : 'Restore';
		changes.push({ key, path, action, source, before, after });
	}
	return { root, session, id, changes };
}

export type RewindPreview = Awaited<ReturnType<typeof previewFileRewind>>;

export async function fileHistoryRewind(
	state: FileHistoryState,
	preview: RewindPreview
) {
	const current = await previewFileRewind(state, preview.id);
	if (!isDeepStrictEqual(current, preview)) {
		throw new Error('Files or session changed. Preview again.');
	}
	let applied = 0;
	for (const change of current.changes) {
		const { path, source, after, key } = change;
		try {
			await checkParents(current.root, key);
			if (!isDeepStrictEqual(await fingerprint(path), change.before)) {
				throw new Error('File changed during rewind');
			}
			if (source && after) {
				await mkdir(dirname(path), { recursive: true });
				const temp = join(dirname(path), `.rewind-${randomUUID()}`);
				await copyFile(source, temp, constants.COPYFILE_EXCL);
				try {
					await chmod(temp, after.mode);
					await rename(temp, path);
				} catch (error) {
					await unlink(temp).catch(() => {});
					throw error;
				}
			} else {
				await unlink(path);
			}
			applied++;
		} catch (error) {
			throw new Error(`Applied ${applied} files. Failed at ${key}: ${error}`);
		}
	}
	return applied;
}
