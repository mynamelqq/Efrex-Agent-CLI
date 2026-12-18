import * as React from 'react';
import { Box, Text } from '../../../ink.js';
import MarkdownText from '../../MarkdownText.js';

export function RejectedPlanMessage({ plan }: { plan?: string }) {
	return (
		<Box flexDirection="column">
			<Text color="ansi:yellow">
				● Plan not approved · continuing in plan mode
			</Text>
			{plan && <MarkdownText text={plan} />}
		</Box>
	);
}
