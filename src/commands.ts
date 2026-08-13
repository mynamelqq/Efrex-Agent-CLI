import fs from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import model from './commands/model/index.js'
import effort from './commands/effort/index.js'
import { memoize } from 'lodash';
import { Command } from './types/command.js';
import { isCommandEnabled } from './types/command.js';
import { CommandResult } from './types/command.js';
import { getCommandName } from './types/command.js';
import resume from './commands/resume/index.js';
import clear from './commands/clear/index.js';
import login from './commands/login/index.js';
import { isUsing3PServices } from './utils/auth.js';
import logout from './commands/logout/index.js';
import exit from './commands/exit/index.js';
import status from './commands/status/index.js';
import theme from './commands/theme/index.js';
import mcp from './commands/mcp/index.js';
import compact from './commands/compact/index.js';
import { ContentBlockParam } from './package/message.js';
import { EffortValue } from './utils/effort.js';
import { ToolUseContext } from './Tool.js';
import { SettingSource } from './utils/settings/constants.js';
export const COMMANDS = memoize((): Command[] => [
  model,
  effort,
  theme,
  clear,
  resume,
  exit,status,
  mcp,compact,

  ...(!isUsing3PServices() ? [logout, login()] : []),
].filter(Boolean))
/**
 * Loads all command sources (skills, plugins, workflows). Memoized by cwd
 * because loading is expensive (disk I/O, dynamic imports).
 */
const loadAllCommands = memoize(async (): Promise<Command[]> => {
  return [
    ...COMMANDS(),
  ]
})
export type CommandResultDisplay = 'skip' | 'system' | 'user'
/**
 * Returns commands available to the current user. The expensive loading is
 * memoized, but availability and isEnabled checks run fresh every call so
 * auth changes (e.g. /login) take effect immediately.
 */
export async function getCommands(): Promise<Command[]> {
  const allCommands = await loadAllCommands()

  // Build base commands without dynamic skills
  const baseCommands = allCommands.filter(
    _ => isCommandEnabled(_),
  )
  return baseCommands
  // // Dedupe dynamic skills - only add if not already present
  // const baseCommandNames = new Set(baseCommands.map(c => c.name))
  // // Insert dynamic skills after plugin skills but before built-in commands
  // const builtInNames = new Set(COMMANDS().map(c => c.name))
  // const insertIndex = baseCommands.findIndex(c => builtInNames.has(c.name))

  // if (insertIndex === -1) {
  //   return [...baseCommands]
  // }

  // return [
  //   ...baseCommands.slice(0, insertIndex),
  //   ...baseCommands.slice(insertIndex),
  // ]
}
export function findCommand(
  commandName: string,
  commands: Command[],
): Command | undefined {
  return commands.find(
    _ =>
      _.name === commandName ||
      getCommandName(_) === commandName ||
      _.aliases?.includes(commandName),
  )
}
export function hasCommand(commandName: string, commands: Command[]): boolean {
  return findCommand(commandName, commands) !== undefined
}
export {getCommandName}
export function getCommand(commandName: string, commands: Command[]): Command {
  const command = findCommand(commandName, commands)
  if (!command) {
    throw ReferenceError(
      `Command ${commandName} not found. Available commands: ${commands
        .map(_ => {
          const name = getCommandName(_)
          return _.aliases ? `${name} (aliases: ${_.aliases.join(', ')})` : name
        })
        .sort((a, b) => a.localeCompare(b))
        .join(', ')}`,
    )
  }

  return command
}
export const builtInCommandNames = memoize(
  (): Set<string> =>
    new Set(COMMANDS().flatMap(_ => [_.name, ...(_.aliases ?? [])])),
)
export type PromptCommand = {
  type: 'prompt'
  progressMessage: string
  contentLength: number // Length of command content in characters (used for token estimation)
  argNames?: string[]
  allowedTools?: string[]
  model?: string
  source: SettingSource | 'builtin' | 'mcp' | 'plugin' | 'bundled'
  disableNonInteractive?: boolean
  // Base directory for skill resources (used to set CLAUDE_PLUGIN_ROOT environment variable for skill hooks)
  skillRoot?: string
  // Execution context: 'inline' (default) or 'fork' (run as sub-agent)
  // 'inline' = skill content expands into the current conversation
  // 'fork' = skill runs in a sub-agent with separate context and token budget
  context?: 'inline' | 'fork'
  // Agent type to use when forked (e.g., 'Bash', 'general-purpose')
  // Only applicable when context is 'fork'
  agent?: string
  effort?: EffortValue
  // Glob patterns for file paths this skill applies to
  // When set, the skill is only visible after the model touches matching files
  paths?: string[]
  getPromptForCommand(
    args: string,
    context: ToolUseContext,
  ): Promise<ContentBlockParam[]>
}