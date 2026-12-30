import type { Command } from '../../types/command.js';

const rewind: Command = {
	type: 'local-jsx',
	name: 'rewind',
	description: 'Restore code, conversation, or both to before a message',
	load: () => import('./rewind.js')
};

export default rewind;
