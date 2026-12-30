import * as React from 'react';
import { Box, Text } from '../../../ink.js';
import type { Question } from '../../../tools/AskUserQuestionTool/AskUserQuestionTool.js';

type Props = {
	questions: Question[];
	currentQuestionIndex: number;
	answers: Record<string, string>;
	isReview: boolean;
};

import { UI_COLORS } from '../../../utils/uiTheme.js';

const ACTIVE = UI_COLORS.accent;
const MUTED = UI_COLORS.textMuted;

export function QuestionNavigationBar({
	questions,
	currentQuestionIndex,
	answers,
	isReview
}: Props): React.ReactNode {
	const answeredCount = questions.filter(question =>
		Boolean(answers[question.question])
	).length;
	const question = questions[currentQuestionIndex];

	return (
		<Box flexDirection="row">
			{isReview ? (
				<>
					<Text color={MUTED}>检查答案</Text>
					<Text color={ACTIVE} bold>
						{' '}
						· 已回答 {answeredCount}/{questions.length}
					</Text>
				</>
			) : (
				<>
					<Text color={MUTED}>
						问题 {currentQuestionIndex + 1}/{questions.length} ·{' '}
						{question?.multiSelect ? '多选题' : '单选题'}
					</Text>
					<Text color={ACTIVE} bold>
						{' '}
						·{' '}
						{question?.header || `问题 ${currentQuestionIndex + 1}`}
					</Text>
				</>
			)}
		</Box>
	);
}
