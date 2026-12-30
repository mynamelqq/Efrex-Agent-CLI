import { describe, expect, test } from 'bun:test';
import chalk from 'chalk';
import { colorize } from '../../ink/colorize.js';
import { stringWidth } from '../../ink/stringWidth.js';
import {
	UI_COLORS,
	fitDisplayWidth,
	padDisplayWidth,
	padLeftDisplayWidth
} from '../../utils/uiTheme.js';
import { getMessageViewportLines } from '../MessageViewport.js';

describe('ink colorize alias & token support', () => {
	test('resolves bare ANSI names and semantic tokens when color is enabled', () => {
		const previousLevel = chalk.level;
		chalk.level = 3;
		try {
			for (const token of [
				'gray',
				'cyanBright',
				'greenBright',
				'yellow',
				'redBright',
				'subtle',
				'suggestion',
				'permission',
				'success',
				'warning',
				'error',
				UI_COLORS.brand,
				UI_COLORS.border
			]) {
				const styled = colorize('hello', token, 'foreground');
				expect(styled).not.toBe('hello');
				expect(styled).toContain('hello');
			}
		} finally {
			chalk.level = previousLevel;
		}
	});
});

describe('uiTheme CJK-safe display width helpers', () => {
	test('fitDisplayWidth never exceeds target width for ASCII or CJK strings', () => {
		const cjk = '正在分析终端界面布局与稳定性问题';
		for (const width of [4, 10, 15, 24]) {
			const fitted = fitDisplayWidth(cjk, width);
			expect(stringWidth(fitted)).toBeLessThanOrEqual(width);
		}
	});

	test('padDisplayWidth and padLeftDisplayWidth produce exact display column width', () => {
		expect(stringWidth(padDisplayWidth('任务列表', 12))).toBe(12);
		expect(stringWidth(padDisplayWidth('非常长的中文标题需要截断', 10))).toBe(
			10
		);
		expect(stringWidth(padLeftDisplayWidth('done · 12s', 20))).toBe(20);
	});
});

describe('MessageViewport plain line layout stability', () => {
	test('keeps user, assistant, tool, and meta lines within column width', () => {
		const width = 48;
		const lines = getMessageViewportLines({
			width,
			messages: [
				{
					id: 1,
					role: 'user',
					text: '帮我优化这个 CLI 界面的极简现代视觉效果和布局稳定性'
				},
				{
					id: 2,
					role: 'tool',
					text: 'Read src/QueryApp.tsx',
					toolDisplayStyle: 'use',
					toolPhase: 'done'
				},
				{
					id: 3,
					role: 'assistant',
					text: '已完成统一配色与布局高度稳定化优化。'
				},
				{
					id: 4,
					role: 'meta',
					text: 'done · 4s'
				}
			]
		});

		expect(lines.length).toBeGreaterThanOrEqual(4);
		for (const line of lines) {
			expect(stringWidth(line)).toBeLessThanOrEqual(width);
		}
	});
});
