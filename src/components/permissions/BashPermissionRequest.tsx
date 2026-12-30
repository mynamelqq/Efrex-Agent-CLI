import * as React from 'react';
import { Box, Text, useInput, useWindowSize } from '../../ink.js';
import type { Color } from '../../ink/styles.js';
import type { PermissionUpdate } from 'src/types/permissions.js';
import type { PermissionRequestProps } from './PermissionRequest.js';
import {
	UI_COLORS,
	fitDisplayWidth,
	horizontalRule
} from '../../utils/uiTheme.js';

type PermissionColor = Color;

type PermissionOption = {
	key: string;
	hotkey: string;
	label: string;
	color: PermissionColor;
	action: () => void;
};

type PermissionInputKey = {
	wheelUp?: boolean;
	wheelDown?: boolean;
	pageUp?: boolean;
	pageDown?: boolean;
	home?: boolean;
	end?: boolean;
	ctrl?: boolean;
};

function isScrollNavigationKey(
	input: string,
	key: PermissionInputKey
): boolean {
	return Boolean(
		key.wheelUp ||
		key.wheelDown ||
		key.pageUp ||
		key.pageDown ||
		key.home ||
		key.end ||
		(key.ctrl && ['b', 'f', 'u', 'd'].includes(input))
	);
}

function fitDisplay(text: string, width: number): string {
	return fitDisplayWidth(text, width);
}

function getNetworkHosts(command: string): string[] {
	const hosts = new Set<string>();
	const urlPattern = /https?:\/\/[^\s"']+/gi;

	for (const match of command.matchAll(urlPattern)) {
		try {
			hosts.add(new URL(match[0]).hostname);
		} catch {
			// Ignore malformed URLs; the tool call above the card contains the
			// complete command for inspection.
		}
	}

	return [...hosts];
}

export function getBashPermissionSummary(
	command: string,
	description: string
): {
	title: string;
	request: string;
	purpose: string;
} {
	const hosts = getNetworkHosts(command);

	return {
		title: '需要你的允许',
		request:
			hosts.length > 0
				? 'efrex 想要访问互联网'
				: 'efrex 想要运行 shell 命令',
		purpose: `用途：${description || '执行请求的操作'}`
	};
}

export function BashPermissionRequest({
	toolUseConfirm,
	toolUseContext,
	onDone,
	onReject,
	onTrustSession,
	toolResultReady,
	currentMessageCount = 0
}: PermissionRequestProps): React.ReactNode {
	void currentMessageCount;

	const { columns } = useWindowSize();
	const contentWidth = Math.max(24, columns - 6);
	const command = String(
		(toolUseConfirm.input as Record<string, unknown>).command ?? ''
	);
	const description = String(
		(toolUseConfirm.input as Record<string, unknown>).description ??
			toolUseConfirm.description ??
			''
	);
	const [selectedIndex, setSelectedIndex] = React.useState(0);
	const [applyingLabel, setApplyingLabel] = React.useState<string | null>(
		null
	);
	const didResolveRef = React.useRef(false);
	const abortSignal = toolUseContext.abortController.signal;

	React.useEffect(() => {
		if (!applyingLabel) {
			return;
		}
		if (toolResultReady || abortSignal.aborted) {
			onDone();
			return;
		}
		const handleAbort = () => onDone();
		abortSignal.addEventListener('abort', handleAbort, { once: true });
		const timer = setTimeout(onDone, 140);
		return () => {
			abortSignal.removeEventListener('abort', handleAbort);
			clearTimeout(timer);
		};
	}, [abortSignal, applyingLabel, onDone, toolResultReady]);

	const startResolution = React.useCallback(
		(label: string, action: () => void | Promise<void>) => {
			if (didResolveRef.current) {
				return;
			}

			didResolveRef.current = true;
			setApplyingLabel(label);
			void Promise.resolve().then(action);
		},
		[]
	);

	const reject = React.useCallback(() => {
		onReject();
		startResolution('Cancelling…', () => {
			toolUseConfirm.onReject();
		});
	}, [onReject, startResolution, toolUseConfirm]);

	const allow = React.useCallback(
		(permissionUpdates: PermissionUpdate[] = []) => {
			startResolution('Applying…', () => {
				toolUseConfirm.onAllow(toolUseConfirm.input, permissionUpdates);
			});
		},
		[startResolution, toolUseConfirm]
	);

	const allowAllCommands = React.useCallback(() => {
		toolUseContext.setAppState(prev => ({
			...prev,
			toolPermissionContext: {
				...prev.toolPermissionContext,
				mode: 'bypassPermissions'
			}
		}));
		onTrustSession?.(toolUseConfirm.toolUseID);
		allow();
	}, [allow, onTrustSession, toolUseConfirm.toolUseID, toolUseContext]);

	const bypassAvailable =
		toolUseContext.getAppState().toolPermissionContext
			.isBypassPermissionsModeAvailable;
	const options = React.useMemo<PermissionOption[]>(
		() => [
			{
				key: 'a',
				hotkey: 'A',
				label: '允许这一次',
				color: UI_COLORS.success,
				action: () => allow()
			},
			...(bypassAvailable
				? [
						{
							key: 'b',
							hotkey: 'B',
							label: '信任本次会话',
							color: UI_COLORS.warning,
							action: allowAllCommands
						}
					]
				: []),
			{
				key: 'd',
				hotkey: 'D',
				label: '不允许',
				color: UI_COLORS.textPrimary,
				action: reject
			}
		],
		[allow, allowAllCommands, bypassAvailable, reject]
	);

	React.useEffect(() => {
		setSelectedIndex(current => Math.min(current, options.length - 1));
	}, [options.length]);

	useInput(
		(input, key, event) => {
			if (isScrollNavigationKey(input, key)) {
				return;
			}

			if (didResolveRef.current) {
				event.stopImmediatePropagation();
				return;
			}

			event.stopImmediatePropagation();
			toolUseConfirm.onUserInteraction();

			if (key.leftArrow || key.upArrow) {
				setSelectedIndex(current =>
					current === 0 ? options.length - 1 : current - 1
				);
				return;
			}

			if (key.rightArrow || key.downArrow || key.tab) {
				setSelectedIndex(current => (current + 1) % options.length);
				return;
			}

			if (key.escape || (key.ctrl && input === 'c')) {
				reject();
				return;
			}

			if (key.return) {
				options[selectedIndex]?.action();
				return;
			}

			const option = options.find(
				item => item.key === input.toLowerCase()
			);
			if (option) {
				option.action();
			}
		},
		{ isActive: true }
	);

	const divider = horizontalRule(contentWidth);
	const summary = getBashPermissionSummary(command, description);
	const minCardHeight = options.length + 5;

	return (
		<Box
			flexDirection="column"
			paddingX={1}
			marginTop={1}
			minHeight={minCardHeight}
		>
			<Text color={UI_COLORS.border}>{divider}</Text>
			<Box flexDirection="row">
				<Text color={UI_COLORS.accent} bold>
					?{' '}
				</Text>
				<Text color={UI_COLORS.textPrimary} bold>
					{fitDisplay('Efrex 想要调用 Bash', contentWidth - 2)}
				</Text>
			</Box>
			<Text color={UI_COLORS.textSecondary}>
				{fitDisplay(
					`意图：${description || summary.request}`,
					contentWidth
				)}
			</Text>
			<Box flexDirection="column" minHeight={options.length + 1}>
				{applyingLabel ? (
					<Text color={UI_COLORS.accent}>{applyingLabel}</Text>
				) : (
					<>
						{options.map((option, index) => {
							const selected = selectedIndex === index;
							return (
								<Text
									key={option.key}
									color={
										selected
											? option.color
											: UI_COLORS.textSecondary
									}
									bold={selected}
								>
									{fitDisplay(
										`${selected ? '› ' : '  '}[${option.hotkey}] ${option.label}`,
										contentWidth
									)}
								</Text>
							);
						})}
						<Text color={UI_COLORS.textMuted}>
							{fitDisplay(
								'↑/↓ select · Enter confirm · Esc decline',
								contentWidth
							)}
						</Text>
					</>
				)}
			</Box>
		</Box>
	);
}
