import * as React from 'react';
import { Box, Text } from '../../../ink.js';

type Props = {
	content: string;
	width: number;
	maxLines?: number;
};

export function PreviewBox({
	content,
	width,
	maxLines = 6
}: Props): React.ReactNode {
	const innerWidth = Math.max(12, width - 4);
	const lines = content.split('\n');
	const visible = lines.slice(0, maxLines);
	const truncated = lines.length > visible.length;

	return (
		<Box flexDirection="column" width={width}>
			<Text color="ansi:blackBright">┌{'─'.repeat(innerWidth)}┐</Text>
			{visible.map((line, index) => (
				<Text key={`${index}-${line}`} color="ansi:blackBright">
					│ <Text color="ansi:white">{line}</Text>
				</Text>
			))}
			{truncated ? <Text color="ansi:blackBright">│ …</Text> : null}
			<Text color="ansi:blackBright">└{'─'.repeat(innerWidth)}┘</Text>
		</Box>
	);
}
