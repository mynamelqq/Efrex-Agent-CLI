import { stringWidth } from '../ink/stringWidth.js';
import type { Color } from '../ink/styles.js';

/**
 * Unified minimalist modern terminal palette.
 * Restrained slate neutrals paired with crisp sky-cyan accents and
 * clear semantic states for high readability across dark terminals.
 */
export const UI_COLORS = {
	// Brand & primary accent
	brand: '#38BDF8' as Color,
	brandSoft: '#7DD3FC' as Color,
	brandSecondary: '#818CF8' as Color,
	accent: '#7DD3FC' as Color,

	// Typography hierarchy
	textPrimary: '#E5E7EB' as Color,
	textSecondary: '#9CA3AF' as Color,
	textMuted: '#6B7280' as Color,
	textSubtle: '#4B5563' as Color,

	// Borders & hairlines
	border: '#374151' as Color,
	borderSubtle: '#2A303C' as Color,
	borderFocus: '#60A5FA' as Color,

	// Surfaces
	surfaceUser: '#1F242D' as Color,
	surfaceUserText: '#F3F4F6' as Color,
	surfaceSubtle: '#181C24' as Color,
	surfaceNotification: '#1C2330' as Color,
	surfaceNotificationText: '#D7E3EF' as Color,

	// Semantic status
	success: '#4ADE80' as Color,
	warning: '#FBBF24' as Color,
	error: '#F87171' as Color,
	info: '#60A5FA' as Color,
	bash: '#C084FC' as Color,
	compact: '#F472B6' as Color
} as const;

export function fitDisplayWidth(text: string, maxWidth: number): string {
	const safeWidth = Math.max(0, Math.floor(maxWidth));
	if (safeWidth === 0) {
		return '';
	}
	if (stringWidth(text) <= safeWidth) {
		return text;
	}
	if (safeWidth === 1) {
		return '…';
	}

	let output = '';
	for (const char of Array.from(text)) {
		if (stringWidth(`${output}${char}…`) > safeWidth) {
			break;
		}
		output += char;
	}
	return `${output}…`;
}

export function padDisplayWidth(text: string, width: number): string {
	const safeWidth = Math.max(0, Math.floor(width));
	const visible = fitDisplayWidth(text, safeWidth);
	const padding = Math.max(0, safeWidth - stringWidth(visible));
	return `${visible}${' '.repeat(padding)}`;
}

export function padLeftDisplayWidth(text: string, width: number): string {
	const safeWidth = Math.max(0, Math.floor(width));
	const visible = fitDisplayWidth(text, safeWidth);
	const padding = Math.max(0, safeWidth - stringWidth(visible));
	return `${' '.repeat(padding)}${visible}`;
}

export function horizontalRule(width: number, char = '─'): string {
	return char.repeat(Math.max(1, Math.floor(width)));
}
