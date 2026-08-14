import * as React from 'react';
import { MessageResponse } from 'src/components/MessageResponse.js';
import { getModeColor } from 'src/utils/permissions/PermissionMode.js';
import { z } from 'zod/v4';
import { Box, Text } from 'src/ink';
import type { Tool } from 'src/Tool.js';
import { buildTool, type ToolDef } from 'src/Tool.js';
import { lazySchema } from 'src/utils/lazySchema.js';
import {
  ASK_USER_QUESTION_TOOL_CHIP_WIDTH,
  ASK_USER_QUESTION_TOOL_NAME,
  ASK_USER_QUESTION_TOOL_PROMPT,
  DESCRIPTION,
  PREVIEW_FEATURE_PROMPT,
} from './prompt.js';
import { BLACK_CIRCLE } from 'src/constants/figures.js';
import { getQuestionPreviewFormat } from 'src/bootstrap/state.js';
const questionOptionSchema = lazySchema(() =>//选项schema
  z.object({
    label: z
      .string()
      .describe(
        'The display text for this option that the user will see and select. Should be concise (1-5 words) and clearly describe the choice.',
      ),
    description: z
      .string()
      .describe(
        'A short neutral explanation of what this option means. Do not reveal a correct answer, recommendation, evaluation, or solution here.',
      ),
    preview: z
      .string()
      .optional()
      .describe(
        'Optional preview content rendered when this option is focused. Use for mockups, code snippets, or visual comparisons that help users compare options. See the tool description for the expected content format.',
      ),
  }),
);
const questionSchema = lazySchema(() =>
  z.object({
    question: z//完整的问题标题
      .string()
      .describe(
        'The complete question to ask the user. Should be clear, specific, and end with a question mark. Example: "Which library should we use for date formatting?" If multiSelect is true, phrase it accordingly, e.g. "Which features do you want to enable?"',
      ),
    header: z//header（标签头）：显示为标签/标记的极短标签（最多 ASK_USER_QUESTION_TOOL_CHIP_WIDTH 个字符）。示例：“认证方式”、“库”、“方案”。
      .string()
      .describe(
        `Very short label displayed as a chip/tag (max ${ASK_USER_QUESTION_TOOL_CHIP_WIDTH} chars). Examples: "Auth method", "Library", "Approach".`,
      ),
    options: z//options（选项列表）：该问题的可选答案列表。必须有 2-4 个选项。每个选项应是互斥的（除非启用了 multiSelect）。不会提供“其他”选项，因为系统会自动生成。
      .array(questionOptionSchema())
      .min(2)
      .max(4)
      .describe(
        `The available choices for this question. Must have 2-4 options. Each option should be a distinct, mutually exclusive choice (unless multiSelect is enabled). There should be no 'Other' option, that will be provided automatically.`,
      ),
    multiSelect: z//multiSelect（多选）：布尔值，默认为 false。设置为 true 时允许用户选择多个选项，而非仅选一个。当选项之间不互斥时使用。
      .boolean()
      .default(false)
      .describe(
        'Set to true to allow the user to select multiple options instead of just one. Use when choices are not mutually exclusive.',
      ),
  }),
);
const annotationsSchema = lazySchema(() => {//注释（annotations）数据模式
  const annotationSchema = z.object({
    preview: z//每个注释对象包含两个可选字段： preview（预览内容）：所选选项的预览内容（如果该问题使用了预览功能）。
      .string()
      .optional()
      .describe('The preview content of the selected option, if the question used previews.'),
    notes: z.string().optional().describe('Free-text notes the user added to their selection.'),//notes（备注）：用户添加到其选择中的自由文本备注。
  });

  return z
    .record(z.string(), annotationSchema)
    .optional()
    .describe(
      'Optional per-question annotations from the user (e.g., notes on preview selections). Keyed by question text.',
    );
});
const UNIQUENESS_REFINE = {//UNIQUENESS_REFINE：防止重复 同一道题里的 option label 不能重复
  check: (data: { questions: { question: string; options: { label: string }[] }[] }) => {
    const questions = data.questions.map(q => q.question);
    if (questions.length !== new Set(questions).size) {
      return false;
    }
    for (const question of data.questions) {
      const labels = question.options.map(opt => opt.label);
      if (labels.length !== new Set(labels).size) {
        return false;
      }
    }
    return true;
  },
  message: 'Question texts must be unique, option labels must be unique within each question',
} as const;
const commonFields = lazySchema(() => ({//输入和其他阶段可能都会用到的一组公共字段。
  answers: z.record(z.string(), z.string()).optional().describe('User answers collected by the permission component'),
  annotations: annotationsSchema(),
  metadata: z
    .object({
      source: z
        .string()
        .optional()
        .describe(
          'Optional identifier for the source of this question (e.g., "remember" for /remember command). Used for analytics tracking.',
        ),
    })
    .optional()
    .describe('Optional metadata for tracking and analytics purposes. Not displayed to user.'),
}));
const inputSchema = lazySchema(() =>
  z
    .strictObject({
      questions: z.array(questionSchema()).min(1).max(4).describe('Questions to ask the user (1-4 questions)'),
      ...commonFields(),
    })
    .refine(UNIQUENESS_REFINE.check, {
      message: UNIQUENESS_REFINE.message,
    }),
);
type InputSchema = ReturnType<typeof inputSchema>;

const outputSchema = lazySchema(() =>
  z.object({
    questions: z.array(questionSchema()).describe('The questions that were asked'),
    answers: z
      .record(z.string(), z.string())
      .describe(
        'The answers provided by the user (question text -> answer string; multi-select answers are comma-separated)',
      ),
    annotations: annotationsSchema(),
  }),
);
type OutputSchema = ReturnType<typeof outputSchema>;

// SDK 模式与内部模式相同，现在“预览”和
// `annotations` 是公共的（可通过 `toolConfig.askUserQuestion` 配置）。
export const _sdkInputSchema = inputSchema;
export const _sdkOutputSchema = outputSchema;

export type Question = z.infer<ReturnType<typeof questionSchema>>;
export type QuestionOption = z.infer<ReturnType<typeof questionOptionSchema>>;
export type Output = z.infer<OutputSchema>;
function AskUserQuestionResultMessage({ answers }: { answers: Output['answers'] }): React.ReactNode {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Box flexDirection="row">
        <Text color={getModeColor('default')}>{BLACK_CIRCLE}&nbsp;</Text>
        <Text>User answered Claude&apos;s questions:</Text>
      </Box>
      <MessageResponse>
        <Box flexDirection="column">
          {Object.entries(answers).map(([questionText, answer]) => (
            <Text key={questionText} color="inactive">
              · {questionText} → {answer}
            </Text>
          ))}
        </Box>
      </MessageResponse>
    </Box>
  );
}

export const AskUserQuestionTool: Tool<InputSchema, Output> = buildTool({
  name: ASK_USER_QUESTION_TOOL_NAME,
  searchHint: 'prompt the user with a multiple-choice question',
  maxResultSizeChars: 100_000,
  shouldDefer: true,//要推迟载入
  async description() {
    return DESCRIPTION;
  },
  get inputSchema(): InputSchema {
    return inputSchema();
  },
  get outputSchema(): OutputSchema {
    return outputSchema();
  },
  userFacingName() {
    return '';
  },
  isEnabled() {
    // 当 --channels 处于活动状态时，用户可能会使用 Telegram/Discord，而不是观看 TUI。如果没有人敲键盘，多项选择对话框就会挂起。通道权限中继已跳过
    // requiresUserInteraction() tools (interactiveHandler.ts) so there's
    // 没有替代批准路径。
    // if ((feature('KAIROS') || feature('KAIROS_CHANNELS')) && getAllowedChannels().length > 0) {
    //   return false;
    // }
    return true;
  },
  isConcurrencySafe() {
    return true;
  },
  isReadOnly() {
    return true;
  },
  requiresUserInteraction() {
    return true;
  },
  async validateInput({ questions }) {
    if (getQuestionPreviewFormat() !== 'html') {
      return { result: true };
    }
    for (const q of questions) {
      for (const opt of q.options) {
        const err = validateHtmlPreview(opt.preview);
        if (err) {
          return {
            result: false,
            message: `Option "${opt.label}" in question "${q.question}": ${err}`,
            errorCode: 1,
          };
        }
      }
    }
    return { result: true };
  },
  async checkPermissions(input) {
    return {
      behavior: 'ask' as const,
      message: 'Answer questions?',
      updatedInput: input,
    };
  },
  renderToolUseMessage() {
    return null;
  },
  renderToolUseProgressMessage() {
    return null;
  },
  renderToolResultMessage({ answers }, _toolUseID) {
    return <AskUserQuestionResultMessage answers={answers} />;
  },
  renderToolUseErrorMessage() {
    return null;
  },
  async call({ questions, answers = {}, annotations }, _context) {
    return {
      data: { questions, answers, ...(annotations && { annotations }) },
    };
  },
  mapToolResultToToolResultBlockParam({ answers, annotations }, toolUseID) {
    const answersText = Object.entries(answers)
      .map(([questionText, answer]) => {
        const annotation = annotations?.[questionText];
        const parts = [`"${questionText}"="${answer}"`];
        if (annotation?.preview) {
          parts.push(`selected preview:\n${annotation.preview}`);
        }
        if (annotation?.notes) {
          parts.push(`user notes: ${annotation.notes}`);
        }
        return parts.join(' ');
      })
      .join(', ');

    return {
      type: 'tool_result',
      content: `User has answered your questions: ${answersText}. You can now continue with the user's answers in mind.`,
      tool_use_id: toolUseID,
    };
  },
} satisfies ToolDef<InputSchema, Output>);




// 轻量级 HTML 片段检查。不是解析器 — HTML5 解析器可以按照规范进行错误恢复并接受任何内容。我们正在检查模型意图
// （它发出 HTML 了吗？）并捕捉我们告诉它不要做的具体事情。
function validateHtmlPreview(preview: string | undefined): string | null {
  if (preview === undefined) return null;
  if (/<\s*(html|body|!doctype)\b/i.test(preview)) {
    return 'preview must be an HTML fragment, not a full document (no <html>, <body>, or <!DOCTYPE>)';
  }
  // SDK consumers typically set this via innerHTML — disallow executable/style
  // tags so a preview can't run code or restyle the host page. Inline event
  // handlers (onclick etc.) are still possible; consumers should sanitize.
  if (/<\s*(script|style)\b/i.test(preview)) {
    return 'preview must not contain <script> or <style> tags. Use inline styles via the style attribute if needed.';
  }
  if (!/<[a-z][^>]*>/i.test(preview)) {
    return 'preview must contain HTML (previewFormat is set to "html"). Wrap content in a tag like <div> or <pre>.';
  }
  return null;
}
