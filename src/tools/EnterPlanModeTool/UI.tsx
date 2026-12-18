import * as React from 'react';
import { BLACK_CIRCLE } from 'src/constants/figures.js';
import { getModeColor } from 'src/utils/permissions/PermissionMode.js';
import { Box, Text } from 'src/ink.js';

export function renderToolUseMessage(): React.ReactNode {
	return null;
}

export function renderToolResultMessage(): React.ReactNode {
	return (
		<Box flexDirection="column" marginTop={1}>
			<Box flexDirection="row">
				<Text color={getModeColor('plan')}>{BLACK_CIRCLE}</Text>
				<Text> Entered plan mode</Text>
			</Box>
			<Box paddingLeft={2}>
				<Text dimColor>
					Efrex is now exploring and designing an implementation
					approach.
				</Text>
			</Box>
		</Box>
	);
}

export function renderToolUseRejectedMessage(): React.ReactNode {
	return (
		<Box flexDirection="row" marginTop={1}>
			<Text color={getModeColor('default')}>{BLACK_CIRCLE}</Text>
			<Text> User declined to enter plan mode</Text>
		</Box>
	);
}
