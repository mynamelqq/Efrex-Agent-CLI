import * as React from 'react';
import { Box, Text, useInput } from '../../../ink.js';
import type { Question } from '../../../tools/AskUserQuestionTool/AskUserQuestionTool.js';
import { PreviewQuestionView } from './PreviewQuestionView.js';
import type { QuestionState } from './use-multiple-choice-state.js';

type Props = {
	question: Question;
	questions: Question[];
	currentQuestionIndex: number;
	answers: Record<string, string>;
	questionStates: Record<string, QuestionState>;
	previewWidth: number;
	onUpdateQuestionState: (
		questionText: string,
		updates: Partial<QuestionState>
	) => void;
	onAnswer: (
		questionText: string,
		value: string | string[],
		textInput?: string,
		shouldAdvance?: boolean
	) => void;
	onCancel: () => void;
	onSubmit: () => void;
	onTabPrev: () => void;
	onTabNext: () => void;
	onInteraction: () => void;
};

import { UI_COLORS } from '../../../utils/uiTheme.js';

const ACTIVE = UI_COLORS.accent;
const TEXT = UI_COLORS.textPrimary;
const MUTED = UI_COLORS.textMuted;

export function QuestionView({
	question,
	questions,
	currentQuestionIndex,
	answers,
	questionStates,
	previewWidth,
	onUpdateQuestionState,
	onAnswer,
	onCancel,
	onSubmit,
	onTabPrev,
	onTabNext,
	onInteraction
}: Props): React.ReactNode {
	const questionText = question.question;
	const state = questionStates[questionText] ?? {
		textInputValue: '',
		focusedIndex: 0,
		isOtherInput: false
	};
	const optionCount = question.options.length;
	const continueIndex = optionCount + 1;
	const maxIndex = question.multiSelect ? continueIndex : optionCount;
	const selectedValues = Array.isArray(state.selectedValue)
		? state.selectedValue
		: [];
	const focusedOption = question.options[state.focusedIndex];

	const update = React.useCallback(
		(updates: Partial<QuestionState>) =>
			onUpdateQuestionState(questionText, updates),
		[onUpdateQuestionState, questionText]
	);

	const saveMultiAnswer = React.useCallback(
		(values: string[], textInput = state.textInputValue) => {
			const labels = values.filter(value => value !== '__other__');
			if (values.includes('__other__') && textInput.trim()) {
				labels.push(textInput.trim());
			}
			onAnswer(questionText, labels, undefined, false);
		},
		[onAnswer, questionText, state.textInputValue]
	);

	const toggleMulti = React.useCallback(
		(index: number) => {
			const value =
				index === optionCount
					? '__other__'
					: question.options[index]?.label;
			if (!value) return;
			const next = selectedValues.includes(value)
				? selectedValues.filter(item => item !== value)
				: [...selectedValues, value];
			update({ selectedValue: next });
			saveMultiAnswer(next);
			if (value === '__other__' && !selectedValues.includes(value)) {
				update({ selectedValue: next, isOtherInput: true });
			}
		},
		[optionCount, question.options, saveMultiAnswer, selectedValues, update]
	);

	useInput((input, key, event) => {
		if (key.wheelUp || key.wheelDown || key.pageUp || key.pageDown) return;
		event.stopImmediatePropagation();
		onInteraction();

		if (state.isOtherInput) {
			if (key.escape) {
				update({ isOtherInput: false });
				return;
			}
			if (key.return) {
				const value = state.textInputValue.trim();
				if (!value) return;
				if (question.multiSelect) {
					const next = selectedValues.includes('__other__')
						? selectedValues
						: [...selectedValues, '__other__'];
					update({
						selectedValue: next,
						isOtherInput: false,
						focusedIndex: continueIndex
					});
					saveMultiAnswer(next, value);
				} else {
					update({ selectedValue: '__other__', isOtherInput: false });
					onAnswer(questionText, '__other__', value);
				}
				return;
			}
			if (key.backspace || key.delete) {
				update({ textInputValue: state.textInputValue.slice(0, -1) });
				return;
			}
			if (!key.ctrl && !key.meta && input) {
				update({ textInputValue: state.textInputValue + input });
			}
			return;
		}

		if (key.escape || (key.ctrl && input === 'c')) return onCancel();
		if (key.leftArrow || (key.shift && key.tab)) return onTabPrev();
		if (key.rightArrow || key.tab) return onTabNext();
		if (key.upArrow) {
			update({
				focusedIndex: (state.focusedIndex + maxIndex) % (maxIndex + 1)
			});
			return;
		}
		if (key.downArrow) {
			update({ focusedIndex: (state.focusedIndex + 1) % (maxIndex + 1) });
			return;
		}

		let targetIndex = state.focusedIndex;
		if (/^[1-5]$/.test(input)) {
			targetIndex = Number(input) - 1;
			if (targetIndex > maxIndex) return;
			update({ focusedIndex: targetIndex });
		} else if (input.toLowerCase() === 'o') {
			targetIndex = optionCount;
			update({ focusedIndex: targetIndex, isOtherInput: true });
			return;
		} else if (
			question.multiSelect &&
			(input.toLowerCase() === 'n' || input.toLowerCase() === 's')
		) {
			if (answers[questionText]) onSubmit();
			return;
		} else if (!key.return && input !== ' ') {
			return;
		}

		if (targetIndex === continueIndex && question.multiSelect) {
			if (answers[questionText]) onSubmit();
			return;
		}
		if (targetIndex === optionCount) {
			update({ isOtherInput: true });
			return;
		}
		const option = question.options[targetIndex];
		if (!option) return;
		if (question.multiSelect) {
			toggleMulti(targetIndex);
		} else {
			update({ selectedValue: option.label });
			onAnswer(questionText, option.label);
		}
	});

	return (
		<Box flexDirection="column">
			<Box marginTop={1}>
				<Text color={TEXT} bold>
					{question.question}
				</Text>
			</Box>
			<Box flexDirection="column" marginTop={1} marginLeft={1}>
				{question.options.map((option, index) => {
					const focused = state.focusedIndex === index;
					const selected = question.multiSelect
						? selectedValues.includes(option.label)
						: state.selectedValue === option.label;
					return (
						<Text
							key={option.label}
							color={
								focused
									? ACTIVE
									: selected
										? 'ansi:greenBright'
										: TEXT
							}
							bold={focused}
						>
							{focused ? '❯' : ' '}{' '}
							{question.multiSelect ? (selected ? '◉' : '◯') : ''}{' '}
							{String.fromCharCode(65 + index)}. {option.label}
						</Text>
					);
				})}
				<Text
					color={state.focusedIndex === optionCount ? ACTIVE : TEXT}
					bold={state.focusedIndex === optionCount}
				>
					{state.focusedIndex === optionCount ? '❯' : ' '}{' '}
					{question.multiSelect
						? selectedValues.includes('__other__')
							? '◉'
							: '◯'
						: ''}{' '}
					{String.fromCharCode(65 + optionCount)}. 其他
					{state.isOtherInput ? `: ${state.textInputValue}▌` : ''}
				</Text>
				{question.multiSelect ? (
					<Text
						color={
							state.focusedIndex === continueIndex
								? ACTIVE
								: MUTED
						}
						bold={state.focusedIndex === continueIndex}
					>
						{state.focusedIndex === continueIndex ? '❯' : ' '}{' '}
						{currentQuestionIndex === questions.length - 1
							? '检查答案'
							: '下一题'}
					</Text>
				) : null}
			</Box>
			{focusedOption?.preview ? (
				<PreviewQuestionView
					label={focusedOption.label}
					preview={focusedOption.preview}
					width={previewWidth}
				/>
			) : null}
			<Box marginTop={1} flexDirection="column">
				<Text color={MUTED}>
					{question.multiSelect
						? '↑/↓ 移动 · Space/1-5 勾选 · N 下一步 · O 其他'
						: '↑/↓ 移动 · Enter/1-5 选择 · O 其他'}
				</Text>
				<Text color={MUTED}>←/→ 切换问题 · Esc 取消</Text>
			</Box>
		</Box>
	);
}
