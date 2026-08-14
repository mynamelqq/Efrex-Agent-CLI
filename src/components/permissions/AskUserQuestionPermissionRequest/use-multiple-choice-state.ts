import * as React from 'react';

export type QuestionState = {
	selectedValue?: string | string[];
	textInputValue: string;
	focusedIndex: number;
	isOtherInput: boolean;
};

type State = {
	currentQuestionIndex: number;
	answers: Record<string, string>;
	questionStates: Record<string, QuestionState>;
	isInTextInput: boolean;
};

type Action =
	| { type: 'next-question' }
	| { type: 'prev-question' }
	| {
			type: 'update-question-state';
			questionText: string;
			updates: Partial<QuestionState>;
	  }
	| {
			type: 'set-answer';
			questionText: string;
			answer: string;
			shouldAdvance: boolean;
	  }
	| { type: 'set-text-input-mode'; isInInput: boolean };

const INITIAL_STATE: State = {
	currentQuestionIndex: 0,
	answers: {},
	questionStates: {},
	isInTextInput: false
};

function reducer(state: State, action: Action): State {
	switch (action.type) {
		case 'next-question':
			return {
				...state,
				currentQuestionIndex: state.currentQuestionIndex + 1,
				isInTextInput: false
			};
		case 'prev-question':
			return {
				...state,
				currentQuestionIndex: Math.max(
					0,
					state.currentQuestionIndex - 1
				),
				isInTextInput: false
			};
		case 'update-question-state': {
			const previous = state.questionStates[action.questionText] ?? {
				textInputValue: '',
				focusedIndex: 0,
				isOtherInput: false
			};
			return {
				...state,
				questionStates: {
					...state.questionStates,
					[action.questionText]: { ...previous, ...action.updates }
				}
			};
		}
		case 'set-answer': {
			const next = {
				...state,
				answers: {
					...state.answers,
					[action.questionText]: action.answer
				}
			};
			return action.shouldAdvance
				? {
						...next,
						currentQuestionIndex: next.currentQuestionIndex + 1,
						isInTextInput: false
					}
				: next;
		}
		case 'set-text-input-mode':
			return { ...state, isInTextInput: action.isInInput };
	}
}

export function useMultipleChoiceState() {
	const [state, dispatch] = React.useReducer(reducer, INITIAL_STATE);

	return {
		...state,
		nextQuestion: React.useCallback(
			() => dispatch({ type: 'next-question' }),
			[]
		),
		prevQuestion: React.useCallback(
			() => dispatch({ type: 'prev-question' }),
			[]
		),
		updateQuestionState: React.useCallback(
			(questionText: string, updates: Partial<QuestionState>) =>
				dispatch({
					type: 'update-question-state',
					questionText,
					updates
				}),
			[]
		),
		setAnswer: React.useCallback(
			(questionText: string, answer: string, shouldAdvance = true) =>
				dispatch({
					type: 'set-answer',
					questionText,
					answer,
					shouldAdvance
				}),
			[]
		),
		setTextInputMode: React.useCallback(
			(isInInput: boolean) =>
				dispatch({ type: 'set-text-input-mode', isInInput }),
			[]
		)
	};
}
