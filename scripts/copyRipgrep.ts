import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// ripgrep.ts resolves the vendor directory relative to the bundled index.js.
export function copyRipgrep(projectRoot: string, outdir: string) {
	const vendor = join('vendor', 'ripgrep');
	const source = join(projectRoot, 'src', 'utils', vendor);
	for (const target of [
		'arm64-darwin',
		'x64-darwin',
		'arm64-linux',
		'x64-linux',
		'x64-win32'
	]) {
		const binary = target.endsWith('-win32') ? 'rg.exe' : 'rg';
		const destination = join(outdir, vendor, target);
		mkdirSync(destination, { recursive: true });
		const output = join(destination, binary);
		copyFileSync(join(source, target, binary), output);
		chmodSync(output, 0o755);
	}
}
