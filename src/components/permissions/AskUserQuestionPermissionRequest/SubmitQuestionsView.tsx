import * as React from 'react';
import { Box, Text, useInput } from '../../../ink.js';
import type { Question } from '../../../tools/AskUserQuestionTool/AskUserQuestionTool.js';

type Props = {
	questions: Question[];
	answers: Record<string, string>;
	allQuestionsAnswered: boolean;
	onBack: () => void;
	onCancel: () => void;
	onSubmit: () => void;
	onInteraction: () => void;
};

import { UI_COLORS } from '../../../utils/uiTheme.js';

const ACTIVE = UI_COLORS.accent;
const TEXT = UI_COLORS.textPrimary;
const MUTED = UI_COLORS.textMuted;

export function SubmitQuestionsView({
	questions,
	answers,
	allQuestionsAnswered,
	onBack,
	onCancel,
	onSubmit,
	onInteraction
}: Props): React.ReactNode {
	const [selectedIndex, setSelectedIndex] = React.useState(0);

	useInput(
		(input, key, event) => {
			if (key.wheelUp || key.wheelDown || key.pageUp || key.pageDown)
				return;
			event.stopImmediatePropagation();
			onInteraction();
			if (key.leftArrow) return onBack();
			if (key.escape || (key.ctrl && input === 'c')) return onCancel();
			if (key.upArrow || key.downArrow || key.tab) {
				setSelectedIndex(index => (index + 1) % 2);
				return;
			}
			if (input.toLowerCase() === 's') return onSubmit();
			if (key.return) {
				if (selectedIndex === 0) onSubmit();
				else onCancel();
			}
		},
		{ isActive: true }
	);

	return (
		<Box flexDirection="column">
			{allQuestionsAnswered ? null : (
				<Box marginTop={1}>
					<Text color="ansi:yellowBright">⚠ 仍有问题尚未回答</Text>
				</Box>
			)}
			<Box flexDirection="column" marginTop={1}>
				{questions.map((question, index) => (
					<Box key={question.question} flexDirection="row">
						<Text color={MUTED}>{index + 1}. </Text>
						<Text color={TEXT}>
							{question.header || question.question}
						</Text>
						<Text
							color={
								answers[question.question]
									? 'ansi:greenBright'
									: MUTED
							}
						>
							{' '}
							· {answers[question.question] || '未回答'}
						</Text>
					</Box>
				))}
			</Box>
			<Box flexDirection="column" marginTop={1}>
				<Text
					color={selectedIndex === 0 ? ACTIVE : TEXT}
					bold={selectedIndex === 0}
				>
					{selectedIndex === 0 ? '❯' : ' '} 提交答案
				</Text>
				<Text
					color={selectedIndex === 1 ? ACTIVE : TEXT}
					bold={selectedIndex === 1}
				>
					{selectedIndex === 1 ? '❯' : ' '} 取消
				</Text>
			</Box>
			<Box marginTop={1}>
				<Text color={MUTED}>
					↑/↓ 选择 · Enter/S 确认 · ← 返回修改 · Esc 取消
				</Text>
			</Box>
		</Box>
	);
}
