import figures from 'figures';
import * as React from 'react';
import { Box, Text, useWindowSize } from '../ink.js';
import type { Task } from '../utils/tasks.js';
import { UI_COLORS, fitDisplayWidth } from '../utils/uiTheme.js';

type Props = {
	tasks: Task[];
	isStandalone?: boolean;
};

const RECENT_COMPLETED_TTL_MS = 30_000;

function byIdAsc(a: Task, b: Task): number {
	const aId = Number(a.id);
	const bId = Number(b.id);
	return Number.isNaN(aId) || Number.isNaN(bId)
		? a.id.localeCompare(b.id)
		: aId - bId;
}

function truncate(value: string, width: number): string {
	return fitDisplayWidth(value, width);
}

function displaySubject(subject: string): string {
	return subject.replace(/^\s*\[[A-Za-z]+\d+\]\s*/, '');
}

/** Persistent Task V2 list. The task files remain the source of truth. */
export default function TaskListV2({ tasks, isStandalone = false }: Props) {
	const { rows, columns } = useWindowSize();
	const [, rerender] = React.useState(0);
	const completedAt = React.useRef(new Map<string, number>());
	const previouslyCompleted = React.useRef(new Set<string>());
	const now = Date.now();
	const completedIds = new Set(
		tasks.filter(task => task.status === 'completed').map(task => task.id)
	);

	for (const id of completedIds) {
		if (!previouslyCompleted.current.has(id)) completedAt.current.set(id, now);
	}
	for (const id of completedAt.current.keys()) {
		if (!completedIds.has(id)) completedAt.current.delete(id);
	}
	previouslyCompleted.current = completedIds;

	React.useEffect(() => {
		const expiry = Math.min(
			...Array.from(completedAt.current.values(), value =>
				value + RECENT_COMPLETED_TTL_MS > Date.now()
					? value + RECENT_COMPLETED_TTL_MS
					: Infinity
			)
		);
		if (!Number.isFinite(expiry)) return;
		const timer = setTimeout(() => rerender(value => value + 1), expiry - Date.now());
		return () => clearTimeout(timer);
	}, [tasks]);

	if (tasks.length === 0) return null;

	const maxDisplay = rows <= 10 ? tasks.length : Math.min(10, Math.max(3, rows - 14));
	const unresolved = new Set(
		tasks.filter(task => task.status !== 'completed').map(task => task.id)
	);
	const recentCompleted = tasks.filter(
		task =>
			task.status === 'completed' &&
			(completedAt.current.get(task.id) ?? 0) + RECENT_COMPLETED_TTL_MS > now
	);
	const olderCompleted = tasks.filter(
		task => task.status === 'completed' && !recentCompleted.includes(task)
	);
	const pending = tasks
		.filter(task => task.status === 'pending')
		.sort((a, b) => {
			const aBlocked = a.blockedBy.some(id => unresolved.has(id));
			const bBlocked = b.blockedBy.some(id => unresolved.has(id));
			return aBlocked === bBlocked ? byIdAsc(a, b) : aBlocked ? 1 : -1;
		});
	const ordered = [
		...recentCompleted.sort(byIdAsc),
		...tasks.filter(task => task.status === 'in_progress').sort(byIdAsc),
		...pending,
		...olderCompleted.sort(byIdAsc)
	];
	const visible = ordered.slice(0, maxDisplay);
	const hidden = ordered.slice(maxDisplay);
	const count = (status: Task['status']) => tasks.filter(task => task.status === status).length;

	return (
		<Box flexDirection="column" marginTop={isStandalone ? 1 : 0} marginLeft={isStandalone ? 2 : 0}>
			{isStandalone ? (
				<Text color={UI_COLORS.textMuted}>
					<Text color={UI_COLORS.textPrimary} bold>
						{tasks.length}
					</Text>{' '}
					tasks · {count('completed')} done · {count('in_progress')} active · {count('pending')} open
				</Text>
			) : null}
			{visible.map(task => {
				const blockers = task.blockedBy.filter(id => unresolved.has(id)).sort();
				const completed = task.status === 'completed';
				const active = task.status === 'in_progress';
				const blocked = blockers.length > 0;
				const icon = blocked
					? '⊘'
					: completed
						? figures.tick
						: active
							? '●'
							: '○';
				const statusLabel = blocked
					? 'blocked'
					: completed
						? 'done'
						: active
							? 'running'
							: 'pending';
				const statusColor = blocked
					? UI_COLORS.warning
					: completed
						? UI_COLORS.success
						: active
							? UI_COLORS.accent
							: UI_COLORS.textMuted;
				return (
					<Box key={task.id} flexDirection="column">
						<Box>
							<Text color={statusColor}>{icon} </Text>
							<Text
								color={
									active
										? UI_COLORS.textPrimary
										: completed || blocked
											? UI_COLORS.textMuted
											: UI_COLORS.textSecondary
								}
								bold={active}
								strikethrough={completed}
								wrap="truncate-end"
							>
								{truncate(displaySubject(task.subject), Math.max(16, columns - 22))}
							</Text>
							<Text color={statusColor}>{'  '}{statusLabel}</Text>
						</Box>
						{active && task.activeForm ? (
							<Text color={UI_COLORS.brandSoft} wrap="truncate-end">
								{'  '}
								{truncate(task.activeForm, Math.max(16, columns - 12))}…
							</Text>
						) : null}
						{blocked ? (
							<Text color={UI_COLORS.warning} wrap="truncate-end">
								{'  '}等待 {blockers.map(id => `#${id}`).join(', ')} 完成
							</Text>
						) : null}
					</Box>
				);
			})}
			{hidden.length > 0 ? (
				<Text color={UI_COLORS.textMuted}>
					… +{hidden.filter(task => task.status === 'in_progress').length} active, {hidden.filter(task => task.status === 'pending').length} pending, {hidden.filter(task => task.status === 'completed').length} done
				</Text>
			) : null}
		</Box>
	);
}
