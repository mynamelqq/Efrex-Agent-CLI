import React from 'react';
import { Box, Text } from '../ink.js';
import { stringWidth } from '../ink/stringWidth.js';
import {
	UI_COLORS,
	fitDisplayWidth,
	horizontalRule,
	padDisplayWidth
} from '../utils/uiTheme.js';

export type WelcomeHeaderProps = {
	brand: string;
	version: string;
	cwd: string;
	model: string | null;
	effort: string;
	width: number;
};

function formatCompactPath(pathValue: string, maxWidth: number): string {
	if (stringWidth(pathValue) <= maxWidth) {
		return pathValue;
	}
	const parts = pathValue.split(/[\\/]/).filter(Boolean);
	if (parts.length <= 2) {
		return fitDisplayWidth(pathValue, maxWidth);
	}
	const tail = `…/${parts.slice(-2).join('/')}`;
	if (stringWidth(tail) <= maxWidth) {
		return tail;
	}
	return fitDisplayWidth(`…/${parts[parts.length - 1] ?? ''}`, maxWidth);
}

function WelcomeHeader({
	brand,
	version,
	cwd,
	model,
	effort,
	width
}: WelcomeHeaderProps): React.ReactNode {
	// Respect narrow terminals strictly so rows never wrap and corrupt scrollback,
	// while capping ultra-wide terminals for clean minimalist proportions.
	const boxWidth = Math.max(24, Math.min(width, 92));
	const innerWidth = Math.max(20, boxWidth - 2);
	const isWide = boxWidth >= 60;
	const topBorder = `╭${horizontalRule(innerWidth)}╮`;
	const bottomBorder = `╰${horizontalRule(innerWidth)}╯`;

	const displayModel = model?.trim() || 'default';
	const displayEffort = effort?.trim() || 'auto';
	const versionTag = version ? `v${version.replace(/^v/, '')}` : '';

	if (!isWide) {
		const contentWidth = Math.max(16, innerWidth - 4);
		const modelLine = fitDisplayWidth(
			`${displayModel} · ${displayEffort}`,
			contentWidth
		);
		const cwdLine = formatCompactPath(cwd, contentWidth);

		return (
			<Box flexDirection="column" flexShrink={0} width={boxWidth}>
				<Text color={UI_COLORS.border}>{topBorder}</Text>
				<SingleColumnRow width={innerWidth}>
					<Text color={UI_COLORS.brand} bold>
						✦{' '}
					</Text>
					<Text color={UI_COLORS.textPrimary} bold>
						{fitDisplayWidth(brand, Math.max(8, contentWidth - 10))}
					</Text>
					{versionTag ? (
						<Text color={UI_COLORS.textMuted}> {versionTag}</Text>
					) : null}
				</SingleColumnRow>
				<SingleColumnRow width={innerWidth}>
					<Text color={UI_COLORS.textSecondary}>{modelLine}</Text>
				</SingleColumnRow>
				<SingleColumnRow width={innerWidth}>
					<Text color={UI_COLORS.textMuted}>{cwdLine}</Text>
				</SingleColumnRow>
				<Text color={UI_COLORS.border}>{bottomBorder}</Text>
				<Text>{' '}</Text>
			</Box>
		);
	}

	// Wide two-column minimalist card: left = session identity, right = quick hints
	const rightColWidth = 22;
	const leftColWidth = Math.max(20, innerWidth - rightColWidth - 5);
	const leftMetaValueWidth = Math.max(12, leftColWidth - 8);
	const metaModelText = fitDisplayWidth(
		`${displayModel} · ${displayEffort}`,
		leftMetaValueWidth
	);
	const metaCwdText = formatCompactPath(cwd, leftMetaValueWidth);

	const headerBrandText = versionTag ? `${brand}  ${versionTag}` : brand;
	const headerBrandFit = fitDisplayWidth(headerBrandText, leftColWidth - 2);
	const headerBrandPad = Math.max(
		0,
		leftColWidth - 2 - stringWidth(headerBrandFit)
	);
	const brandOnlyLen = Math.min(brand.length, headerBrandFit.length);
	const brandPart = headerBrandFit.slice(0, brandOnlyLen);
	const versionPart = headerBrandFit.slice(brandOnlyLen);

	return (
		<Box flexDirection="column" flexShrink={0} width={boxWidth}>
			<Text color={UI_COLORS.border}>{topBorder}</Text>

			<Box flexDirection="row" width={boxWidth}>
				<Text color={UI_COLORS.border}>│</Text>
				<Text>{'  '}</Text>
				<Text color={UI_COLORS.brand} bold>
					✦{' '}
				</Text>
				<Text color={UI_COLORS.textPrimary} bold>
					{brandPart}
				</Text>
				<Text color={UI_COLORS.textMuted}>
					{versionPart}
					{' '.repeat(headerBrandPad)}
				</Text>
				<Text color={UI_COLORS.borderSubtle}>│ </Text>
				<Text color={UI_COLORS.brandSoft}>/model</Text>
				<Text color={UI_COLORS.textMuted}>
					{padDisplayWidth(' · /effort', rightColWidth - 6)}
				</Text>
				<Text>{' '}</Text>
				<Text color={UI_COLORS.border}>│</Text>
			</Box>

			<Box flexDirection="row" width={boxWidth}>
				<Text color={UI_COLORS.border}>│</Text>
				<Text>{'  '}</Text>
				<Text color={UI_COLORS.textMuted}>{'model   '}</Text>
				<Text color={UI_COLORS.textPrimary}>
					{padDisplayWidth(metaModelText, leftMetaValueWidth)}
				</Text>
				<Text color={UI_COLORS.borderSubtle}>│ </Text>
				<Text color={UI_COLORS.brandSoft}>/plan</Text>
				<Text color={UI_COLORS.textMuted}>
					{padDisplayWidth('  · /status', rightColWidth - 5)}
				</Text>
				<Text>{' '}</Text>
				<Text color={UI_COLORS.border}>│</Text>
			</Box>

			<Box flexDirection="row" width={boxWidth}>
				<Text color={UI_COLORS.border}>│</Text>
				<Text>{'  '}</Text>
				<Text color={UI_COLORS.textMuted}>{'cwd     '}</Text>
				<Text color={UI_COLORS.textSecondary}>
					{padDisplayWidth(metaCwdText, leftMetaValueWidth)}
				</Text>
				<Text color={UI_COLORS.borderSubtle}>│ </Text>
				<Text color={UI_COLORS.textMuted}>
					{padDisplayWidth('Shift+Tab · mode', rightColWidth)}
				</Text>
				<Text>{' '}</Text>
				<Text color={UI_COLORS.border}>│</Text>
			</Box>

			<Text color={UI_COLORS.border}>{bottomBorder}</Text>
			<Text>{' '}</Text>
		</Box>
	);
}

function SingleColumnRow({
	width,
	children
}: {
	width: number;
	children: React.ReactNode;
}): React.ReactNode {
	return (
		<Box flexDirection="row" width={width + 2}>
			<Text color={UI_COLORS.border}>│</Text>
			<Box
				flexDirection="row"
				width={width}
				paddingLeft={2}
				paddingRight={2}
				overflow="hidden"
			>
				{children}
			</Box>
			<Text color={UI_COLORS.border}>│</Text>
		</Box>
	);
}

export default React.memo(WelcomeHeader, (previous, next) => {
	return (
		previous.brand === next.brand &&
		previous.version === next.version &&
		previous.cwd === next.cwd &&
		previous.model === next.model &&
		previous.effort === next.effort &&
		previous.width === next.width
	);
});
