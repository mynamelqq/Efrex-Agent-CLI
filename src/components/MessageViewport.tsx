import React from 'react';
import { Box, Text } from '../ink.js';
import type { Color } from '../ink/styles.js';
import chalk from 'chalk';
import { stringWidth } from '../ink/stringWidth.js';
import MarkdownText, {
	containsMarkdownTable,
	StreamingMarkdownText
} from './MarkdownText.js';
import { OffscreenFreeze } from './OffscreenFreeze.js';
import MessageHeader from './MessageHeader.js';
import WelcomeHeader, { type WelcomeHeaderProps } from './WelcomeHeader.js';
import { UI_COLORS } from '../utils/uiTheme.js';

const USER_MESSAGE_BG = UI_COLORS.surfaceUser;
const USER_MESSAGE_FG = UI_COLORS.surfaceUserText;
const ASSISTANT_BRAND = UI_COLORS.brand;
const API_ERROR_COLOR = UI_COLORS.error;

export type ViewportMessage = {
	id: number;
	role: 'user' | 'assistant' | 'tool' | 'meta';
	text: string;
	content?: React.ReactNode;
	toolPhase?: 'call' | 'done' | 'error';
	toolDisplayStyle?: 'use' | 'result' | 'progress';
	/** Marks output from local commands or user interrupts */
	commandType?: 'slash' | 'bash' | 'interrupt';
	toolUseId?: string;
	animatePrefix?: 'blink';
	tone?: 'error';
	compactMcpLabel?: string;
	toolName?: string;
	/** Stable text representation of the tool call (without progress updates) */
	baseText?: string;
	/** Meta-rendered row that participates in tool-block vertical spacing. */
	isCollapsedToolGroup?: boolean;
};

type Props = {
	header?: React.ReactNode;
	welcomeHeader?: WelcomeHeaderProps;
	headerLines?: string[];
	messages: ViewportMessage[];
	width: number;
	alertMessage?: string | null;
	statusLine?: string | null;
	blinkOn?: boolean;
	variant?: 'default' | 'transcript';
};

type LineOptions = {
	headerLines?: string[];
	messages: ViewportMessage[];
	width: number;
	alertMessage?: string | null;
	statusLine?: string | null;
	blinkOn?: boolean;
	variant?: 'default' | 'transcript';
};

export function getMessageViewportLines({
	headerLines = [],
	messages,
	width,
	alertMessage,
	statusLine,
	blinkOn = false,
	variant = 'default'
}: LineOptions): string[] {
	return [
		...headerLines,
		...(alertMessage ? [chalk.red(`错误: ${alertMessage}`)] : []),
		...messages.flatMap(message =>
			renderMessage(message, width, blinkOn, variant)
		),
		...(statusLine ? [chalk.yellow(statusLine)] : [])
	];
}

const ViewportWelcomeHeader = React.memo(function ViewportWelcomeHeader(
	props: WelcomeHeaderProps
): React.ReactNode {
	return <WelcomeHeader {...props} />;
});

function MessageViewport({
	header,
	welcomeHeader,
	headerLines,
	messages,
	width,
	alertMessage,
	statusLine,
	blinkOn = false,
	variant = 'default'
}: Props) {
	return (
		<Box flexDirection="column" flexShrink={0} width="100%">
			{header ??
				(welcomeHeader ? (
					<ViewportWelcomeHeader {...welcomeHeader} />
				) : (
					<MessageHeader lines={headerLines} />
				))}
			{alertMessage ? (
				<Box flexDirection="row" marginBottom={1}>
					<Text color={API_ERROR_COLOR} bold>
						{'✗ '}
					</Text>
					<Text color={API_ERROR_COLOR}>{alertMessage}</Text>
				</Box>
			) : null}
			{messages.map((message, index) => (
				<ViewportMessageRow
					key={getViewportMessageKey(message)}
					message={message}
					previousMessage={messages[index - 1]}
					width={width}
					blinkOn={blinkOn}
					variant={variant}
				/>
			))}
			{statusLine ? <Text color={UI_COLORS.warning}>{statusLine}</Text> : null}
		</Box>
	);
}

export default React.memo(
	MessageViewport,
	(previous, next) =>
		previous.header === next.header &&
		previous.welcomeHeader === next.welcomeHeader &&
		previous.headerLines === next.headerLines &&
		previous.messages === next.messages &&
		previous.width === next.width &&
		previous.alertMessage === next.alertMessage &&
		previous.statusLine === next.statusLine &&
		previous.variant === next.variant
);

type ViewportMessageRowProps = {
	message: ViewportMessage;
	previousMessage: ViewportMessage | undefined;
	width: number;
	blinkOn: boolean;
	variant: 'default' | 'transcript';
};

const ViewportMessageRow = React.memo(
	function ViewportMessageRow({
		message,
		previousMessage,
		width,
		blinkOn,
		variant
	}: ViewportMessageRowProps): React.ReactNode {
		return (
			<OffscreenFreeze>
				<Box flexDirection="column" width="100%">
					{shouldInsertViewportSpacer(previousMessage, message) ? (
						<Text> </Text>
					) : null}
					{renderMessageNode(message, width, blinkOn, variant)}
				</Box>
			</OffscreenFreeze>
		);
	},
	(previous, next) => {
		const contentStable =
			previous.message.content === next.message.content ||
			(Boolean(previous.message.isCollapsedToolGroup) &&
				Boolean(next.message.isCollapsedToolGroup) &&
				previous.message.text === next.message.text) ||
			(previous.message.role === 'tool' &&
				next.message.role === 'tool' &&
				previous.message.toolPhase !== 'call' &&
				next.message.toolPhase !== 'call' &&
				previous.message.text === next.message.text);

		return (
			previous.width === next.width &&
			(previous.message.animatePrefix !== 'blink' ||
				previous.blinkOn === next.blinkOn) &&
			previous.variant === next.variant &&
			previous.message.id === next.message.id &&
			previous.message.role === next.message.role &&
			previous.message.text === next.message.text &&
			contentStable &&
			previous.message.toolPhase === next.message.toolPhase &&
			previous.message.toolDisplayStyle ===
				next.message.toolDisplayStyle &&
			previous.message.toolUseId === next.message.toolUseId &&
			previous.message.isCollapsedToolGroup ===
				next.message.isCollapsedToolGroup &&
			previous.message.animatePrefix === next.message.animatePrefix &&
			previous.previousMessage?.id === next.previousMessage?.id &&
			previous.previousMessage?.role === next.previousMessage?.role &&
			previous.previousMessage?.toolDisplayStyle ===
				next.previousMessage?.toolDisplayStyle
		);
	}
);

function getViewportMessageKey(message: ViewportMessage): string {
	return [
		message.id,
		message.role,
		message.toolUseId ?? '',
		message.toolDisplayStyle ?? '',
		message.toolPhase ?? ''
	].join(':');
}

function shouldInsertViewportSpacer(
	previousMessage: ViewportMessage | undefined,
	currentMessage: ViewportMessage
): boolean {
	if (!previousMessage) {
		return false;
	}

	// Keep tool results/progress visually attached to the tool call above them.
	if (
		currentMessage.role === 'tool' &&
		currentMessage.toolDisplayStyle &&
		currentMessage.toolDisplayStyle !== 'use'
	) {
		return false;
	}

	if (previousMessage.isCollapsedToolGroup) {
		return true;
	}

	if (previousMessage.role === 'meta') {
		return false;
	}

	return true;
}

function renderMessageNode(
	message: ViewportMessage,
	width: number,
	blinkOn: boolean,
	variant: 'default' | 'transcript'
): React.ReactNode {
	if (message.role === 'meta') {
		if (message.content) {
			return message.content;
		}

		const content = message.text ? padMetaLine(message.text, width) : ' ';
		return (
			<Text
				key={message.id}
				color={UI_COLORS.textMuted}
				dim
				wrap="truncate-end"
			>
				{content}
			</Text>
		);
	}

	// Assistant text must reach MarkdownText below. The plain-string fast path
	// strips Markdown structure and would render table separators verbatim.
	if (!message.content && message.role !== 'assistant') {
		return renderMessage(message, width, blinkOn, variant).map(
			(line, index) => (
				<Text key={`${message.id}-${index}`} wrap="truncate-end">
					{line || ' '}
				</Text>
			)
		);
	}

	if (message.role === 'user') {
		if (variant === 'transcript') {
			return (
				<Box key={message.id} flexDirection="row" width={width}>
					<Box flexShrink={0} width={5}>
						<Text color="#8b949e">you </Text>
					</Box>
					<Box
						flexDirection="column"
						flexGrow={1}
						flexShrink={1}
						width={Math.max(1, width - 5)}
					>
						{message.content ? (
							message.content
						) : (
							<MarkdownText
								text={message.text}
								width={Math.max(1, width - 5)}
							/>
						)}
					</Box>
				</Box>
			);
		}

		return (
			<Box key={message.id} flexDirection="row" width={width}>
				<Box backgroundColor={USER_MESSAGE_BG} flexShrink={0} width={3}>
					<Text color={UI_COLORS.accent} bold>
						{' › '}
					</Text>
				</Box>
				<Box
					backgroundColor={USER_MESSAGE_BG}
					flexDirection="column"
					flexGrow={1}
					flexShrink={1}
					width={Math.max(1, width - 3)}
				>
					{message.content ? (
						message.content
					) : (
						<MarkdownText
							text={message.text}
							width={Math.max(1, width - 3)}
						/>
					)}
				</Box>
			</Box>
		);
	}

	if (message.role === 'assistant') {
		const assistantPrefix =
			variant === 'transcript'
				? message.animatePrefix === 'blink'
					? blinkOn
						? '│  '
						: '   '
					: '│  '
				: message.animatePrefix === 'blink'
					? blinkOn
						? '✦  '
						: '   '
					: '✦  ';

		return (
			<Box
				key={message.id}
				flexDirection="row"
				flexWrap="nowrap"
				width={width}
			>
				<Box flexShrink={0} width={3}>
					<Text
						bold={variant !== 'transcript'}
						color={
							message.tone === 'error'
								? API_ERROR_COLOR
								: variant === 'transcript'
									? '#4fd1c5'
									: ASSISTANT_BRAND
						}
					>
						{assistantPrefix}
					</Text>
				</Box>
				<Box
					flexDirection="column"
					flexGrow={1}
					flexShrink={1}
					width={Math.max(1, width - 3)}
				>
					{message.content && !containsMarkdownTable(message.text) ? (
						message.content
					) : message.animatePrefix === 'blink' ? (
						<StreamingMarkdownText
							text={message.text || ' '}
							width={Math.max(8, width - 3)}
						/>
					) : (
						<MarkdownText
							text={message.text}
							width={Math.max(8, width - 3)}
						/>
					)}
				</Box>
			</Box>
		);
	}

	const { toolPrefix, prefixColor } = getToolPrefix(
		message,
		blinkOn,
		false,
		variant
	);
	const hasNestedResultPrefix =
		Boolean(message.content) && message.toolDisplayStyle !== 'use';
	const toolPrefixWidth = hasNestedResultPrefix ? 1 : 3;

	return (
		<Box
			key={message.id}
			flexDirection="row"
			flexWrap="nowrap"
			width={width}
		>
			<Box flexShrink={0} width={toolPrefixWidth}>
				<Text color={prefixColor}>
					{hasNestedResultPrefix ? ' ' : toolPrefix}
				</Text>
			</Box>
			<Box
				flexDirection="column"
				flexGrow={1}
				flexShrink={1}
				width={Math.max(1, width - toolPrefixWidth)}
			>
				{message.content ? (
					message.content
				) : (
					<Text wrap="wrap">{message.text || ' '}</Text>
				)}
			</Box>
		</Box>
	);
}

function renderMessage(
	message: ViewportMessage,
	width: number,
	blinkOn: boolean,
	variant: 'default' | 'transcript'
): string[] {
	if (message.role === 'meta') {
		return [chalk.gray.dim(padMetaLine(message.text, width))];
	}

	if (message.role === 'user') {
		const plainLines = plainTextToLines(
			message.text,
			variant === 'transcript'
				? Math.max(1, width - 5)
				: Math.max(1, width - 2)
		);
		if (variant === 'transcript') {
			return plainLines.map(
				(line, index) =>
					`${index === 0 ? chalk.hex('#8b949e')('you  ') : '     '}${chalk.hex('#c9d1d9')(line)}`
			);
		}

		return [
			...plainLines.map((line, index) => {
				const prefix = index === 0 ? ' › ' : '   ';
				return chalk.bgHex(USER_MESSAGE_BG).hex(USER_MESSAGE_FG)(
					padPlain(
						`${prefix}${truncatePlain(line, Math.max(1, width - 3))}`,
						width
					)
				);
			})
		];
	}

	if (message.role === 'tool') {
		const color =
			message.toolDisplayStyle === 'use' && message.toolPhase === 'error'
				? chalk.redBright
				: chalk.gray;
		const { toolPrefix } = getToolPrefix(message, blinkOn, true, variant);
		const prefixWidth = message.toolDisplayStyle === 'use' ? 3 : 6;

		return wrapPlain(message.text, Math.max(1, width - prefixWidth)).map(
			(line, index) =>
				`${index === 0 ? toolPrefix : ' '.repeat(prefixWidth)}${color(line)}`
		);
	}

	const plainLines = plainTextToLines(message.text, Math.max(8, width - 3));
	const assistantPrefix =
		variant === 'transcript'
			? message.animatePrefix === 'blink'
				? blinkOn
					? chalk.hex('#4fd1c5')('│  ')
					: '   '
				: chalk.hex('#4fd1c5')('│  ')
			: message.animatePrefix === 'blink'
				? blinkOn
					? chalk.hex(ASSISTANT_BRAND).bold('✦  ')
					: '   '
				: chalk.hex(ASSISTANT_BRAND).bold('✦  ');

	return plainLines.map(
		(line, index) => `${index === 0 ? assistantPrefix : '   '}${line}`
	);
}

function padMetaLine(text: string, width: number): string {
	const safeWidth = Math.max(1, width);
	const visibleText = truncatePlain(text, safeWidth);
	const padding = Math.max(0, safeWidth - stringWidth(visibleText));
	return `${' '.repeat(padding)}${visibleText}`;
}

function getToolPrefix(
	message: ViewportMessage,
	blinkOn: boolean,
	useChalk = false,
	variant: 'default' | 'transcript' = 'default'
): { toolPrefix: string; prefixColor: Color } {
	const prefixColor: Color =
		message.toolDisplayStyle === 'use'
			? message.toolPhase === 'error'
				? UI_COLORS.error
				: message.toolPhase === 'done'
					? UI_COLORS.success
					: UI_COLORS.accent
			: UI_COLORS.textMuted;
	const accent = (value: string) =>
		useChalk ? chalk.hex(UI_COLORS.accent)(value) : value;
	const success = (value: string) =>
		useChalk ? chalk.hex(UI_COLORS.success)(value) : value;
	const red = (value: string) =>
		useChalk ? chalk.hex(UI_COLORS.error)(value) : value;
	const gray = (value: string) =>
		useChalk ? chalk.hex(UI_COLORS.textMuted)(value) : value;
	if (message.commandType === 'interrupt') {
		return { toolPrefix: gray('⎿  '), prefixColor: UI_COLORS.textMuted };
	}

	if (message.toolDisplayStyle === 'use') {
		if (message.toolPhase === 'call' && message.animatePrefix === 'blink') {
			return {
				toolPrefix: blinkOn
					? variant === 'transcript'
						? accent('◦  ')
						: accent('•  ')
					: '   ',
				prefixColor
			};
		}

		if (message.toolPhase === 'error') {
			return {
				toolPrefix: red(variant === 'transcript' ? '◆  ' : '●  '),
				prefixColor
			};
		}

		if (message.toolPhase === 'done') {
			return {
				toolPrefix: success(variant === 'transcript' ? '◇  ' : '●  '),
				prefixColor
			};
		}

		return {
			toolPrefix: accent(variant === 'transcript' ? '◇  ' : '●  '),
			prefixColor
		};
	}

	return {
		toolPrefix: gray(variant === 'transcript' ? '   ·  ' : '   ⎿  '),
		prefixColor
	};
}

function plainTextToLines(markdown: string, width: number): string[] {
	return trimTrailingBlankLines(
		wrapPlain(stripMarkdownSyntax(markdown), width)
	);
}

function stripMarkdownSyntax(text: string): string {
	return text
		.replace(/\r\n/g, '\n')
		.replace(/\r/g, '\n')
		.replace(/^#{1,6}\s+/gm, '')
		.replace(/^\s{0,3}>\s?/gm, '')
		.replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/gm, '')
		.replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/gm, '')
		.replace(/^\s*(`{3,}|~{3,})\s*[\w.+-]*\s*$/gm, '')
		.replace(/\[([^\]\n]+)\]\([^)]+\)/g, '$1')
		.replace(/`([^`\n]+)`/g, '$1')
		.replace(/\*\*([\s\S]+?)\*\*/g, '$1')
		.replace(/__([\s\S]+?)__/g, '$1')
		.replace(/~~([\s\S]+?)~~/g, '$1')
		.replace(/\*([^*\n]+)\*/g, '$1')
		.replace(/_([^_\n]+)_/g, '$1');
}

function wrapPlain(text: string, width: number): string[] {
	return wrapStyled(text, width);
}

function wrapStyled(text: string, width: number): string[] {
	const safeWidth = Math.max(1, width);
	const result: string[] = [];

	for (const logicalLine of text.split('\n')) {
		if (logicalLine.length === 0) {
			result.push('');
			continue;
		}

		let current = '';
		for (const char of Array.from(logicalLine)) {
			const next = current + char;
			if (stringWidth(next) > safeWidth) {
				result.push(current);
				current = char;
			} else {
				current = next;
			}
		}
		result.push(current);
	}

	return result;
}

function truncatePlain(text: string, width: number): string {
	if (stringWidth(text) <= width) {
		return text;
	}

	let output = '';
	for (const char of Array.from(text)) {
		if (stringWidth(output + char) > width - 1) {
			break;
		}
		output += char;
	}
	return `${output}…`;
}

function padPlain(text: string, width: number): string {
	return text + ' '.repeat(Math.max(0, width - stringWidth(text)));
}

function trimTrailingBlankLines(lines: string[]): string[] {
	let end = lines.length;
	while (end > 1 && lines[end - 1] === '') {
		end--;
	}
	return lines.slice(0, end);
}
