import * as React from 'react';
import { Box, Text, useInput, useWindowSize } from '../../ink.js';
import { getPlan, getPlanFilePath } from '../../utils/plans.js';
import { wrapVisualLines } from '../MarkdownText.js';
import type { PermissionRequestProps } from './PermissionRequest.js';
import { UI_COLORS, horizontalRule } from '../../utils/uiTheme.js';

export function PlanModePermissionRequest({
	toolUseConfirm: confirm,
	toolUseContext,
	onDone,
	onReject,
	planResultReady
}: PermissionRequestProps) {
	const entering = confirm.tool.name === 'EnterPlanMode';
	const { columns, rows } = useWindowSize();
	const [review] = React.useState(() =>
		entering
			? null
			: {
					plan: getPlan(toolUseContext.agentId),
					planFilePath: getPlanFilePath(toolUseContext.agentId)
				}
	);
	const plan = review?.plan;
	const hasPlan = !!plan?.trim();
	const canTrust =
		hasPlan &&
		!toolUseContext.agentId &&
		toolUseContext.getAppState().toolPermissionContext
			.isBypassPermissionsModeAvailable;
	// Keep the existing decline shortcut even when trust is available.
	const declineIndex = hasPlan ? 2 : 1;
	const options = entering
		? ['Yes, enter plan mode', 'No, continue without planning']
		: hasPlan
			? [
					'Yes, manually approve edits',
					'Yes, auto-accept edits',
					'No, keep planning',
					...(canTrust ? ['信任本次会话 (bypass permissions)'] : [])
				]
			: ['Yes, exit without a plan', 'No, keep planning'];
	const [choice, setChoice] = React.useState(0);
	const [feedback, setFeedback] = React.useState<string | null>(null);
	const [offset, setOffset] = React.useState(0);
	const [applying, setApplying] = React.useState(false);
	const settled = React.useRef(false);
	const reservedRows = options.length + 3;
	const height = Math.max(1, Math.min(16, rows - reservedRows - 3));
	const lines = React.useMemo(
		() =>
			wrapVisualLines(
				plan?.replace(/\t/g, '    ') ?? '',
				Math.max(1, columns - 6)
			),
		[plan, columns]
	);
	const start = Math.min(offset, Math.max(0, lines.length - height));
	const end = Math.min(lines.length, start + height);
	const abort = toolUseContext.abortController.signal;

	React.useEffect(() => {
		const cancel = () => {
			if (!settled.current) {
				settled.current = true;
				confirm.onAbort();
			}
			onDone();
		};
		if (abort.aborted) return cancel();
		if (applying && planResultReady) return onDone();
		abort.addEventListener('abort', cancel, { once: true });
		return () => abort.removeEventListener('abort', cancel);
	}, [applying, planResultReady, abort, onDone, confirm]);

	function choose(index: number) {
		if (settled.current || index >= options.length) return;
		settled.current = true;
		setApplying(true);
		if (index === declineIndex) {
			onReject();
			confirm.onReject(
				entering
					? 'User declined plan mode. Continue without entering plan mode.'
					: feedback?.trim()
						? 'User declined this plan. Stay in plan mode and revise it: ' +
							feedback.trim()
						: 'User declined this plan. Stay in plan mode and ask what to revise.'
			);
		} else {
			confirm.onAllow(
				entering
					? {}
					: {
							...review,
							approvalMode:
								canTrust && index === 3
									? 'bypassPermissions'
									: hasPlan && index === 1
										? 'acceptEdits'
										: 'default'
						},
				[]
			);
		}
	}

	useInput((input, key, event) => {
		if (key.ctrl && input === 'c') return;
		event.stopImmediatePropagation();
		if (settled.current) return;
		confirm.onUserInteraction();
		if (feedback !== null) {
			if (key.escape) setFeedback(null);
			else if (key.return) choose(declineIndex);
			else if (key.backspace || key.delete)
				setFeedback(Array.from(feedback).slice(0, -1).join(''));
			else if (!key.ctrl && !key.meta && !key.tab)
				setFeedback(feedback + input.replace(/[\r\n]+/g, ' '));
			return;
		}
		if (key.tab && hasPlan) setFeedback('');
		else if (key.escape) choose(declineIndex);
		else if (key.return) choose(choice);
		else if (/^[1-4]$/.test(input) && Number(input) <= options.length)
			choose(Number(input) - 1);
		else if (key.upArrow || key.downArrow)
			setChoice(
				i =>
					(i + (key.upArrow ? -1 : 1) + options.length) %
					options.length
			);
		else if (key.pageUp || key.leftArrow)
			setOffset(Math.max(0, start - height));
		else if (key.pageDown || key.rightArrow)
			setOffset(Math.min(end, Math.max(0, lines.length - height)));
	});

	return (
		<Box
			flexDirection="column"
			paddingX={1}
			marginTop={1}
			minHeight={hasPlan ? height + reservedRows + 1 : reservedRows + 1}
		>
			<Text color={UI_COLORS.border}>
				{horizontalRule(Math.max(24, columns - 6))}
			</Text>
			<Text bold color={UI_COLORS.warning}>
				{entering
					? 'Enter plan mode?'
					: hasPlan
						? 'Ready to code?'
						: 'Exit plan mode?'}
			</Text>
			<Text color={UI_COLORS.textMuted} wrap="truncate-end">
				{entering
					? 'Explore the code and draft a plan before editing.'
					: hasPlan
						? review?.planFilePath
						: 'No plan has been written.'}
			</Text>
			{hasPlan && (
				<Box height={height} flexDirection="column" overflowY="hidden">
					{lines.slice(start, end).map((line, i) => (
						<Text
							key={i}
							wrap="truncate-end"
							color={
								line.startsWith('#')
									? UI_COLORS.brandSoft
									: UI_COLORS.textPrimary
							}
							bold={line.startsWith('#')}
						>
							{line || ' '}
						</Text>
					))}
				</Box>
			)}
			{applying ? (
				<Text color={UI_COLORS.accent}>Applying…</Text>
			) : feedback !== null ? (
				<Box flexDirection="column" height={3}>
					<Text color={UI_COLORS.accent}>What should change?</Text>
					<Text color={UI_COLORS.textPrimary} wrap="truncate-start">
						{feedback}▏
					</Text>
					<Text color={UI_COLORS.textMuted} wrap="truncate-end">
						Enter to send · Esc to return
					</Text>
				</Box>
			) : (
				options.map((label, i) => (
					<Text
						key={label}
						wrap="truncate-end"
						color={
							choice === i
								? UI_COLORS.accent
								: UI_COLORS.textSecondary
						}
						bold={choice === i}
					>
						{choice === i ? '› ' : '  '}
						{i + 1}. {label}
					</Text>
				))
			)}
			<Text color={UI_COLORS.textMuted} wrap="truncate-end">
				{hasPlan &&
					start +
						1 +
						'–' +
						end +
						'/' +
						lines.length +
						'  ←/→ page · Tab feedback · '}
				↑/↓ select · Enter confirm · Esc decline
			</Text>
		</Box>
	);
}
