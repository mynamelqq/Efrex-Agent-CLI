import * as React from 'react';
import { Box, Text, useInput, useWindowSize } from '../../ink.js';
import { UI_COLORS } from '../../utils/uiTheme.js';
import type {
	LocalJSXCommandCall,
	LocalJSXCommandContext,
	LocalJSXCommandOnDone
} from '../../types/command.js';
import { selectableUserMessagesFilter } from '../../components/MessageSelector.js';
import { getUserMessageText } from '../../utils/messages.js';
import type { UserMessage } from '../../package/message.js';
import { fileHistoryEnabled } from '../../utils/fileHistory.js';
import {
	fileHistoryRewind,
	previewFileRewind,
	type RewindPreview
} from '../../utils/fileRewind.js';

const modes = [
	{ value: 'both', label: 'Restore code and conversation' },
	{ value: 'conversation', label: 'Restore conversation' },
	{ value: 'code', label: 'Restore code' },
	{ value: 'cancel', label: 'Never mind' }
] as const;

type Mode = (typeof modes)[number]['value'];
type Selection = {
	preview?: RewindPreview;
	error?: string;
};

function labelFor(message: UserMessage) {
	return getUserMessageText(message)?.replace(/\s+/g, ' ').trim() || '[attachment]';
}

function Rewind({
	context,
	choices,
	onDone
}: {
	context: LocalJSXCommandContext;
	choices: UserMessage[];
	onDone: LocalJSXCommandOnDone;
}) {
	const { rows } = useWindowSize();
	const size = Math.max(1, Math.min(6, rows - 6));
	const [selected, select] = React.useState(0);
	const [option, focus] = React.useState(0);
	const [selection, setSelection] = React.useState<Selection>();
	const [busy, setBusy] = React.useState('');
	const pending = React.useRef(false);
	const message = choices[selected]!;
	const preview = selection?.preview;
	const options = preview
		? modes
		: modes.filter(m => m.value === 'conversation' || m.value === 'cancel');

	function close() {
		onDone(undefined, { display: 'skip' });
	}

	async function chooseMessage() {
		const state = context.getAppState().fileHistory;
		focus(0);
		if (!fileHistoryEnabled() || !state.snapshots.some(s => s.messageId === message.uuid)) {
			setSelection({});
			return;
		}
		pending.current = true;
		setBusy('Checking files...');
		try {
			const result = await previewFileRewind(state, message.uuid);
			setSelection(result.changes.length ? { preview: result } : {});
		} catch (error) {
			setSelection({ error: String(error) });
		} finally {
			pending.current = false;
			setBusy('');
		}
	}

	async function apply(mode: Mode) {
		if (mode === 'cancel') return close();
		pending.current = true;
		setBusy('Applying...');
		try {
			if (mode === 'code' || mode === 'both') {
				if (!preview) throw new Error('Checkpoint unavailable');
				try {
					await fileHistoryRewind(context.getAppState().fileHistory, preview);
				} finally {
					for (const change of preview.changes) {
						context.readFileState.delete(change.path);
					}
				}
			}
			if (mode === 'conversation' || mode === 'both') {
				context.restoreConversation(message);
			}
			// No command transcript or query may overwrite the restored draft.
			close();
		} catch (error) {
			onDone(`Rewind stopped. ${error instanceof Error ? error.message : error}`, {
				display: 'system'
			});
		}
	}

	useInput((input, key) => {
		if (pending.current) return;
		if (key.ctrl && input === 'c') return close();
		if (key.escape) {
			if (selection) setSelection(undefined);
			else close();
			return;
		}
		const step = key.downArrow ? 1 : key.upArrow ? -1 : 0;
		if (key.return) {
			if (selection) void apply(options[option]!.value);
			else void chooseMessage();
		} else if (step) {
			const move = selection ? focus : select;
			const length = selection ? options.length : choices.length;
			move(i => Math.max(0, Math.min(length - 1, i + step)));
		}
	});

	const cursor = selection ? option : selected;
	const start = Math.floor(cursor / size) * size;
	const items = selection
		? options.slice(start, start + size).map(m => m.label)
		: choices.slice(start, start + size).map(labelFor);
	const count = preview?.changes.length;
	const detail = selection?.error
		? `Code unavailable · ${selection.error}`
		: count
			? `${count} tracked ${count === 1 ? 'file differs' : 'files differ'} · Local edits may be lost`
			: 'No file changes available to restore';
	return (
		<Box
			flexDirection="column"
			paddingX={1}
			minHeight={size + 4}
			height={size + 4}
		>
			<Text bold color={UI_COLORS.textPrimary} wrap="truncate">
				<Text color={UI_COLORS.brand}>↺ </Text>
				{selection ? 'Rewind to before this message' : 'Rewind'}
			</Text>
			<Text color={UI_COLORS.textSecondary} wrap="truncate-middle">
				{selection ? labelFor(message) : 'Choose a user message · newest first'}
			</Text>
			<Text color={UI_COLORS.textMuted} wrap="truncate">
				{selection ? detail : `Message ${selected + 1} of ${choices.length}`}
			</Text>
			<Box flexDirection="column" height={size}>
				{items.map((label, i) => {
					const isSelected = start + i === cursor;
					return (
						<Text
							key={i}
							color={
								isSelected
									? UI_COLORS.accent
									: UI_COLORS.textSecondary
							}
							bold={isSelected}
							wrap="truncate-middle"
						>
							{isSelected ? '› ' : '  '}
							{label}
						</Text>
					);
				})}
			</Box>
			<Text color={busy ? UI_COLORS.accent : UI_COLORS.textMuted} wrap="truncate">
				{busy || (selection ? '↑/↓ select · Enter confirm · Esc back' : '↑/↓ select · Enter continue · Esc cancel')}
			</Text>
		</Box>
	);
}

export const call: LocalJSXCommandCall = async (onDone, context) => {
	const choices = context.messages.filter(selectableUserMessagesFilter).reverse();
	if (!choices.length) {
		onDone('No user messages to rewind.', { display: 'system' });
		return;
	}
	return <Rewind context={context} choices={choices} onDone={onDone} />;
};
