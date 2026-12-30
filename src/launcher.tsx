import React from 'react'
import { Box, Text, useApp, useInput } from './ink.js'
import QueryApp from './QueryApp.js'
import { isWorkSpaceTruested, trustFoler } from '../utils/load.js'
import { Props as queryAppProps } from './QueryApp.js'
import { EBP, DBP } from './ink/termio/dec.js'
import { AppStateProvider } from './state/AppState.js'
import { AppState } from './state/AppState.js'
import { ThemeProvider } from '@anthropic/ink'
import { UI_COLORS } from './utils/uiTheme.js'
function TrustPrompt({ onTrust }: { onTrust: () => void }) {
  const { exit } = useApp()
  const [selectedIndex, setSelectedIndex] = React.useState(0)
  const options = [
    { label: '信任此工作目录', value: 'trust' },
    { label: '不信任并退出', value: 'reject' },
  ]

  useInput((input, key) => {
    if (key.upArrow || key.downArrow) {
      setSelectedIndex(index => (index === 0 ? 1 : 0))
      return
    }

    if (key.return) {
      if (options[selectedIndex]?.value === 'trust') {
        trustFoler()
        onTrust()
      } else {
        exit()
      }
      return
    }

    if (key.ctrl && input === 'c') {
      exit()
    }
  })

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={UI_COLORS.border}
      paddingX={2}
      paddingY={1}
      marginX={1}
      marginTop={1}
    >
      <Text bold color={UI_COLORS.textPrimary}>
        <Text color={UI_COLORS.brand}>✦ </Text>
        工作目录信任确认
      </Text>
      <Box marginTop={1}>
        <Text color={UI_COLORS.textMuted}>当前目录 · </Text>
        <Text color={UI_COLORS.textSecondary}>{process.cwd()}</Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        {options.map((option, index) => {
          const selected = index === selectedIndex
          return (
            <Box key={option.value}>
              <Text color={selected ? UI_COLORS.accent : UI_COLORS.textMuted}>
                {selected ? '› ' : '  '}
              </Text>
              <Text
                color={selected ? UI_COLORS.accent : UI_COLORS.textSecondary}
                bold={selected}
              >
                {option.label}
              </Text>
            </Box>
          )
        })}
      </Box>
      <Box marginTop={1}>
        <Text color={UI_COLORS.textMuted}>↑/↓ 选择 · Enter 确认 · Ctrl+C 退出</Text>
      </Box>
    </Box>
  )
}
type AppWrapperProps = {
  initialState: AppState;
};
type LauncherProps = AppWrapperProps & queryAppProps;
export default function Launcher(props: LauncherProps) {
  const { initialState, ...replProps } = props;
  const [trusted, setTrusted] = React.useState(isWorkSpaceTruested())
  React.useEffect(() => {
    // Enable bracketed paste mode
    process.stdout.write(EBP)
    return () => {
      // Disable bracketed paste mode
      process.stdout.write(DBP)
    }
  }, [])
  // ThemeProvider seeds from the saved theme via the callbacks wired up in
  // initThemeConfig(), and owns the live preview used by /theme.
  return (
    <ThemeProvider>
      {!trusted ? (
        <TrustPrompt onTrust={() => setTrusted(true)} />
      ) : (
        <AppStateProvider initialState={initialState}>
          <QueryApp
            {...replProps}  >
          </QueryApp>
        </AppStateProvider>
      )}
    </ThemeProvider>
  )
}
