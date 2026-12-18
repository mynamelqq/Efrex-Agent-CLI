import * as React from 'react';
import MarkdownText from 'src/components/MarkdownText.js';
import { MessageResponse } from 'src/components/MessageResponse.js';
import { RejectedPlanMessage } from 'src/components/messages/UserToolResultMessage/RejectedPlanMessage.js';
import { BLACK_CIRCLE } from 'src/constants/figures.js';
import { getModeColor } from 'src/utils/permissions/PermissionMode.js';
import { Box, Text } from 'src/ink.js';
import { getDisplayPath } from 'src/utils/file.js';
import type { Output } from './ExitPlanModeV2Tool.js';

export function renderToolUseMessage(): React.ReactNode {
	return null;
}

export function renderToolResultMessage(output: Output): React.ReactNode {
	const { plan, filePath } = output;
	const isEmpty = !plan || plan.trim() === '';
	const displayPath = filePath ? getDisplayPath(filePath) : '';
	const awaitingLeaderApproval = output.awaitingLeaderApproval;

	// Simplified message for empty plans
	if (isEmpty) {
		return (
			<Box flexDirection="column" marginTop={1}>
				<Box flexDirection="row">
					<Text color={getModeColor('plan')}>{BLACK_CIRCLE}</Text>
					<Text> Exited plan mode</Text>
				</Box>
			</Box>
		);
	}

	// When awaiting leader approval, show a different message
	if (awaitingLeaderApproval) {
		return (
			<Box flexDirection="column" marginTop={1}>
				<Box flexDirection="row">
					<Text color={getModeColor('plan')}>{BLACK_CIRCLE}</Text>
					<Text> Plan submitted for team lead approval</Text>
				</Box>
				<MessageResponse>
					<Box flexDirection="column">
						{filePath && (
							<Text dimColor>Plan file: {displayPath}</Text>
						)}
						<Text dimColor>
							Waiting for team lead to review and approve...
						</Text>
					</Box>
				</MessageResponse>
			</Box>
		);
	}

	return (
		<Box flexDirection="column" marginTop={1}>
			<Box flexDirection="row">
				<Text color={getModeColor('plan')}>{BLACK_CIRCLE}</Text>
				<Text> Plan approved</Text>
			</Box>
			<MessageResponse>
				<Box flexDirection="column">
					{filePath && (
						<Text dimColor>Plan saved to: {displayPath}</Text>
					)}
					<MarkdownText text={plan} />
				</Box>
			</MessageResponse>
		</Box>
	);
}

export function renderToolUseRejectedMessage(
	input: Record<string, unknown>
): React.ReactNode {
	return (
		<RejectedPlanMessage
			plan={typeof input.plan === 'string' ? input.plan : undefined}
		/>
	);
}
