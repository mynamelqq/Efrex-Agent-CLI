import * as React from 'react';
import { Box, Text, useWindowSize } from '../../../ink.js';
import { AskUserQuestionTool } from '../../../tools/AskUserQuestionTool/AskUserQuestionTool.js';
import type { PermissionRequestProps } from '../PermissionRequest.js';
import { QuestionNavigationBar } from './QuestionNavigationBar.js';
import { QuestionView } from './QuestionView.js';
import { SubmitQuestionsView } from './SubmitQuestionsView.js';
import { useMultipleChoiceState } from './use-multiple-choice-state.js';

const MIN_CONTENT_HEIGHT = 14;

export function AskUserQuestionPermissionRequest({
	toolUseConfirm,
	onDone,
	onReject
}: PermissionRequestProps): React.ReactNode {
	const parsed = React.useMemo(
		() => AskUserQuestionTool.inputSchema.safeParse(toolUseConfirm.input),
		[toolUseConfirm.input]
	);
	const questions = parsed.success ? parsed.data.questions : [];
	const { columns } = useWindowSize();
	const contentWidth = Math.max(32, columns - 8);
	const maxQuestionBodyHeight = questions.reduce((height, question) => {
		const previewHeight = question.options.some(option => option.preview)
			? 10
			: 0;
		return Math.max(height, question.options.length + previewHeight + 9);
	}, MIN_CONTENT_HEIGHT);
	const reviewBodyHeight = questions.length + 8;
	const bodyHeight = Math.max(
		MIN_CONTENT_HEIGHT,
		maxQuestionBodyHeight,
		reviewBodyHeight
	);
	const state = useMultipleChoiceState();
	const resolved = React.useRef(false);
	const displayFinished = React.useRef(false);
	const finishDisplay = React.useCallback(() => {
		if (displayFinished.current) return;
		displayFinished.current = true;
		onDone();
	}, [onDone]);

	const currentQuestion = questions[state.currentQuestionIndex];
	const isInSubmitView = state.currentQuestionIndex === questions.length;
	const allQuestionsAnswered = questions.every(question =>
		Boolean(state.answers[question.question])
	);

	const cancel = React.useCallback(() => {
		if (resolved.current) return;
		resolved.current = true;
		onReject();
		finishDisplay();
		toolUseConfirm.onReject();
	}, [finishDisplay, onReject, toolUseConfirm]);

	const submitAnswers = React.useCallback(
		(answers: Record<string, string>) => {
			if (resolved.current) return;
			resolved.current = true;
			finishDisplay();
			toolUseConfirm.onAllow({ ...toolUseConfirm.input, answers }, []);
		},
		[finishDisplay, toolUseConfirm]
	);

	const answerQuestion = React.useCallback(
		(
			questionText: string,
			value: string | string[],
			textInput?: string,
			shouldAdvance = true
		) => {
			const answer = Array.isArray(value)
				? value.join(', ')
				: value === '__other__'
					? textInput?.trim() || ''
					: value;

			if (
				questions.length === 1 &&
				!Array.isArray(value) &&
				shouldAdvance
			) {
				submitAnswers({ ...state.answers, [questionText]: answer });
				return;
			}
			state.setAnswer(questionText, answer, shouldAdvance);
		},
		[questions.length, state, submitAnswers]
	);

	const tabPrev = React.useCallback(() => {
		if (state.currentQuestionIndex > 0) state.prevQuestion();
	}, [state]);
	const tabNext = React.useCallback(() => {
		const maxIndex = questions.length - 1;
		if (state.currentQuestionIndex < maxIndex) state.nextQuestion();
	}, [questions.length, state]);

	if (!parsed.success || questions.length === 0) {
		return (
			<Text color="ansi:redBright">无法显示这些问题：输入格式无效。</Text>
		);
	}

	return (
		<Box
			flexDirection="column"
			width={contentWidth}
			minHeight={bodyHeight + 2}
		>
			<QuestionNavigationBar
				questions={questions}
				currentQuestionIndex={state.currentQuestionIndex}
				answers={state.answers}
				isReview={isInSubmitView}
			/>
			<Text color="#7f8999">{'─'.repeat(contentWidth)}</Text>
			<Box flexDirection="column" minHeight={bodyHeight}>
				{currentQuestion ? (
					<QuestionView
						question={currentQuestion}
						questions={questions}
						currentQuestionIndex={state.currentQuestionIndex}
						answers={state.answers}
						questionStates={state.questionStates}
						previewWidth={Math.min(contentWidth, 72)}
						onUpdateQuestionState={state.updateQuestionState}
						onAnswer={answerQuestion}
						onCancel={cancel}
						onSubmit={state.nextQuestion}
						onTabPrev={tabPrev}
						onTabNext={tabNext}
						onInteraction={toolUseConfirm.onUserInteraction}
					/>
				) : (
					<SubmitQuestionsView
						questions={questions}
						answers={state.answers}
						allQuestionsAnswered={allQuestionsAnswered}
						onBack={state.prevQuestion}
						onCancel={cancel}
						onSubmit={() => submitAnswers(state.answers)}
						onInteraction={toolUseConfirm.onUserInteraction}
					/>
				)}
			</Box>
		</Box>
	);
}
