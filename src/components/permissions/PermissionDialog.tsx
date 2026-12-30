import * as React from 'react';
import { Box, Text } from '../../ink.js';
import type { Color } from '../../ink/styles.js';
import { UI_COLORS } from '../../utils/uiTheme.js';

type PermissionDialogProps = {
	title: string;
	subtitle?: React.ReactNode;
	color?: Color;
	titleRight?: React.ReactNode;
	children: React.ReactNode;
};

export function PermissionDialog({
	title,
	subtitle,
	color = UI_COLORS.accent,
	titleRight,
	children
}: PermissionDialogProps): React.ReactNode {
	return (
		<Box
			flexDirection="column"
			borderStyle="single"
			borderColor={UI_COLORS.border}
			borderLeft={false}
			borderRight={false}
			borderBottom={false}
			marginTop={1}
		>
			<Box paddingX={1} paddingTop={0} paddingBottom={0} flexDirection="column">
				<Box justifyContent="space-between">
					<Box flexDirection="row" flexGrow={1}>
						<Text color={color} bold>
							✦{' '}
						</Text>
						<Text color={UI_COLORS.textPrimary} bold>
							{title}
						</Text>
						{subtitle ? (
							<Text color={UI_COLORS.textMuted}>  {subtitle}</Text>
						) : null}
					</Box>
					{titleRight}
				</Box>
			</Box>
			<Box flexDirection="column" paddingX={1}>
				{children}
			</Box>
		</Box>
	);
}
