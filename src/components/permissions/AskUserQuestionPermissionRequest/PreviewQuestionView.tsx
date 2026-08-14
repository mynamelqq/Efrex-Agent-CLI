import * as React from 'react';
import { Box, Text } from '../../../ink.js';
import { PreviewBox } from './PreviewBox.js';

type Props = {
	label: string;
	preview: string;
	width: number;
};

export function PreviewQuestionView({
	label,
	preview,
	width
}: Props): React.ReactNode {
	return (
		<Box flexDirection="column" marginTop={1}>
			<Text color="ansi:yellowBright">预览 · {label}</Text>
			<PreviewBox content={preview} width={width} />
		</Box>
	);
}
