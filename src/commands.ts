import plan from './commands/plan/index.js';
import model from './commands/model/index.js';
import effort from './commands/effort/index.js';
import { memoize } from 'lodash';
import { Command } from './types/command.js';
import { isCommandEnabled } from './types/command.js';
import { getCommandName } from './types/command.js';
import resume from './commands/resume/index.js';
import rewind from './commands/rewind/index.js';
import clear from './commands/clear/index.js';
import login from './commands/login/index.js';
import { isUsing3PServices } from './utils/auth.js';
import logout from './commands/logout/index.js';
import exit from './commands/exit/index.js';
import status from './commands/status/index.js';
import theme from './commands/theme/index.js';
import mcp from './commands/mcp/index.js';
import branch from './commands/branch/index.js';
import compact from './commands/compact/index.js';
import { ContentBlockParam } from './package/message.js';
import { EffortValue } from './utils/effort.js';
import { ToolUseContext } from './Tool.js';
import { SettingSource } from './utils/settings/constants.js';
import { logForDebugging } from './utils/debug.js';
import { logError } from './utils/log.js';
import { toError } from './utils/errors.js';
import {
  clearSkillCaches,
  getDynamicSkills,
  getSkillDirCommands,
} from './skills/loadSkillsDir.js';
import { getBundledSkills } from './skills/bundledSkills.js';
export const COMMANDS = memoize((): Command[] => [
  model,
  plan,
  effort,
  theme,
  clear,
  resume,
  rewind,
  branch,
  exit,status,
  mcp,compact,

  ...(!isUsing3PServices() ? [logout, login()] : []),
].filter(Boolean))

async function getSkills(cwd: string): Promise<{
  skillDirCommands: Command[]
  bundledSkills: Command[]
}> {
  try {
    const [skillDirCommands] = await Promise.all([
      getSkillDirCommands(cwd).catch(err => {
        logError(toError(err))
        logForDebugging(
          'Skill directory commands failed to load, continuing without them',
        )
        return []
      }),

    ])
    logForDebugging(
      `getSkills returning: ${skillDirCommands.length} skill dir commands`,
    )
      // Bundled skills are registered synchronously at startup
    const bundledSkills = getBundledSkills()
    return {
      skillDirCommands,
      bundledSkills,
    }
  } catch (err) {
    // This should never happen since we catch at the Promise level, but defensive
    logError(toError(err))
    logForDebugging('Unexpected error in getSkills, returning empty')
    return {
      skillDirCommands: [],
      bundledSkills: [],
    }
  }
}
/**
 * Loads all command sources (skills, plugins, workflows). Memoized by cwd
 * because loading is expensive (disk I/O, dynamic imports).
 */
const loadAllCommands = memoize(async (cwd: string): Promise<Command[]> => {
    const [
    { skillDirCommands,  bundledSkills },
    
  ] = await Promise.all([
    getSkills(cwd),
  ])
  return [
    ...bundledSkills,
    ...skillDirCommands,
    ...COMMANDS(),
  ]
})
export type CommandResultDisplay = 'skip' | 'system' | 'user'
/**
 * Returns commands available to the current user. The expensive loading is
 * memoized, but availability and isEnabled checks run fresh every call so
 * auth changes (e.g. /login) take effect immediately.
 */
// export async function getCommands(): Promise<Command[]> {
//   const allCommands = await loadAllCommands()

//   // Build base commands without dynamic skills
//   const baseCommands = allCommands.filter(
//     _ => isCommandEnabled(_),
//   )
//   return baseCommands
//   // // Dedupe dynamic skills - only add if not already present
//   // const baseCommandNames = new Set(baseCommands.map(c => c.name))
//   // // Insert dynamic skills after plugin skills but before built-in commands
//   // const builtInNames = new Set(COMMANDS().map(c => c.name))
//   // const insertIndex = baseCommands.findIndex(c => builtInNames.has(c.name))

//   // if (insertIndex === -1) {
//   //   return [...baseCommands]
//   // }

//   // return [
//   //   ...baseCommands.slice(0, insertIndex),
//   //   ...baseCommands.slice(insertIndex),
//   // ]
// }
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


// SkillTool shows ALL prompt-based commands that the model can invoke
// This includes both skills (from /skills/) and commands (from /commands/)
export const getSkillToolCommands = memoize(
  async (cwd: string): Promise<Command[]> => {
    const allCommands = await getCommands(cwd)
    return allCommands.filter(
      cmd =>
        cmd.type === 'prompt' &&
        !cmd.disableModelInvocation &&
        cmd.source !== 'builtin' &&
        // Always include skills from /skills/ dirs, bundled skills, and legacy /commands/ entries
        // (they all get an auto-derived description from the first line if frontmatter is missing).
        // Plugin/MCP commands still require an explicit description to appear in the listing.
        (cmd.loadedFrom === 'bundled' ||
          cmd.loadedFrom === 'skills' ||
          cmd.loadedFrom === 'commands_DEPRECATED' ||
          cmd.hasUserSpecifiedDescription ||
          cmd.whenToUse),
    )
  },
)
// Filters commands to include only skills. Skills are commands that provide
// specialized capabilities for the model to use. They are identified by
// loadedFrom being 'skills', 'plugin', or 'bundled', or having disableModelInvocation set.
export const getSlashCommandToolSkills = memoize(
  async (cwd: string): Promise<Command[]> => {
    try {
      const allCommands = await getCommands(cwd)
      return allCommands.filter(
        cmd =>
          cmd.type === 'prompt' &&
          cmd.source !== 'builtin' &&
          (cmd.hasUserSpecifiedDescription || cmd.whenToUse) &&
          (cmd.loadedFrom === 'skills' ||
            cmd.loadedFrom === 'plugin' ||
            cmd.loadedFrom === 'bundled' ||
            cmd.disableModelInvocation),
      )
    } catch (error) {
      logError(toError(error))
      // Return empty array rather than throwing - skills are non-critical
      // This prevents skill loading failures from breaking the entire system
      logForDebugging('Returning empty skills array due to load failure')
      return []
    }
  },
)
/**
 * Returns commands available to the current user. The expensive loading is
 * memoized, but availability and isEnabled checks run fresh every call so
 * auth changes (e.g. /login) take effect immediately.
 */
export async function getCommands(cwd: string): Promise<Command[]> {
  const allCommands = await loadAllCommands(cwd)

  // Get dynamic skills discovered during file operations
  const dynamicSkills = getDynamicSkills()

  // Build base commands without dynamic skills
  const baseCommands = allCommands.filter(_ => isCommandEnabled(_))
  if (dynamicSkills.length === 0) {
    return baseCommands
  }

  // Dedupe dynamic skills - only add if not already present
  const baseCommandNames = new Set(baseCommands.map(c => c.name))
  const uniqueDynamicSkills = dynamicSkills.filter(
    s => !baseCommandNames.has(s.name) && isCommandEnabled(s),
  )

  if (uniqueDynamicSkills.length === 0) {
    return baseCommands
  }

  // Insert dynamic skills after plugin/disk skills but before built-in commands
  const builtInNames = new Set(COMMANDS().map(c => c.name))
  const insertIndex = baseCommands.findIndex(c => builtInNames.has(c.name))

  if (insertIndex === -1) {
    return [...baseCommands, ...uniqueDynamicSkills]
  }

  return [
    ...baseCommands.slice(0, insertIndex),
    ...uniqueDynamicSkills,
    ...baseCommands.slice(insertIndex),
  ]
}

/**
 * Clear memoization caches for command lookups without wiping dynamically discovered skills.
 */
export function clearCommandMemoizationCaches(): void {
  loadAllCommands.cache?.clear?.()
  getSkillToolCommands.cache?.clear?.()
  getSlashCommandToolSkills.cache?.clear?.()
}

/**
 * Clear all command and skill disk caches (called on file change or /clear).
 */
export function clearCommandsCache(): void {
  clearSkillCaches()
  clearCommandMemoizationCaches()
}
