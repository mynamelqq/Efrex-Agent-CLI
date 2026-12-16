import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  clearBundledSkills,
  getBundledSkills,
  registerBundledSkill,
} from '../bundledSkills.js'
import { initBundledSkills } from '../bundled/index.js'
import {
  activateConditionalSkillsForPaths,
  addSkillDirectories,
  clearDynamicSkills,
  clearSkillCaches,
  discoverSkillDirsForPaths,
  getDynamicSkills,
  getSkillDirCommands,
  onDynamicSkillsLoaded,
} from '../loadSkillsDir.js'
import {
  clearCommandsCache,
  findCommand,
  getCommands,
  getSkillToolCommands,
} from '../../commands.js'
import { SkillTool } from '../../tools/SkillTool/SkillTool.js'
import {
  renderToolResultMessage,
  renderToolUseMessage,
} from '../../tools/SkillTool/UI.js'
import {
  getSkillListingAttachments,
  resetSentSkillNames,
} from '../../utils/attachments.js'
import { normalizeAttachmentForAPI } from '../../utils/api.js'
import { setProjectRoot } from '../../bootstrap/state.js'
import { getDefaultAppState } from '../../state/AppStateStore.js'
import type { ToolUseContext } from '../../Tool.js'

function createMockToolUseContext(overrides?: Partial<ToolUseContext>): ToolUseContext {
  const appState = getDefaultAppState()
  return {
    options: {
      commands: [],
      debug: false,
      mainLoopModel: 'claude-sonnet-4-6',
      tools: [SkillTool],
      verbose: false,
      thinkingConfig: { type: 'disabled' },
      mcpClients: [],
      mcpResources: {},
      isNonInteractiveSession: true,
    },
    abortController: new AbortController(),
    readFileState: new Map() as unknown as ToolUseContext['readFileState'],
    getAppState: () => appState,
    setAppState: () => {},
    setToolJSX: () => {},
    messages: [],
    ...overrides,
  } as ToolUseContext
}

describe('skill loading and execution mechanism', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'chatui-skills-test-'))
    clearBundledSkills()
    clearDynamicSkills()
    clearCommandsCache()
    resetSentSkillNames()
    setProjectRoot(tempDir)
  })

  afterEach(() => {
    clearBundledSkills()
    clearDynamicSkills()
    clearCommandsCache()
    resetSentSkillNames()
    rmSync(tempDir, { recursive: true, force: true })
  })

  test('initBundledSkills registers verify skill with prompt expansion', async () => {
    initBundledSkills()
    const bundled = getBundledSkills()
    const verify = bundled.find(c => c.name === 'verify')
    expect(verify).toBeDefined()
    expect(verify?.type).toBe('prompt')
    expect(verify?.loadedFrom).toBe('bundled')

    const ctx = createMockToolUseContext()
    if (verify?.type === 'prompt') {
      const blocks = await verify.getPromptForCommand('check login flow', ctx)
      const text = blocks
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map(b => b.text)
        .join('\n')
      expect(text).toContain('Base directory for this skill:')
      expect(text).toContain('## User Request')
      expect(text).toContain('check login flow')
    }
  })

  test('loads unconditional and conditional skills from .efrex/skills', async () => {
    const skillsRoot = join(tempDir, '.efrex', 'skills')
    mkdirSync(join(skillsRoot, 'hello-skill'), { recursive: true })
    writeFileSync(
      join(skillsRoot, 'hello-skill', 'SKILL.md'),
      `---
description: Greet the user warmly
---
Say hello to $ARGUMENTS!
`,
      'utf8',
    )

    mkdirSync(join(skillsRoot, 'ts-only'), { recursive: true })
    writeFileSync(
      join(skillsRoot, 'ts-only', 'SKILL.md'),
      `---
description: TypeScript helper
paths: src/**/*.ts
---
Check TypeScript strictness.
`,
      'utf8',
    )

    const loaded = await getSkillDirCommands(tempDir)
    expect(loaded.some(c => c.name === 'hello-skill')).toBe(true)
    expect(loaded.some(c => c.name === 'ts-only')).toBe(false)

    // Activate conditional skill when matching path is touched
    let notified = false
    const unsub = onDynamicSkillsLoaded(() => {
      notified = true
    })
    const activated = activateConditionalSkillsForPaths(
      [join(tempDir, 'src', 'app.ts')],
      tempDir,
    )
    unsub()

    expect(activated).toEqual(['ts-only'])
    expect(notified).toBe(true)
    expect(getDynamicSkills().some(c => c.name === 'ts-only')).toBe(true)

    const allCommands = await getCommands(tempDir)
    expect(findCommand('hello-skill', allCommands)).toBeDefined()
    expect(findCommand('ts-only', allCommands)).toBeDefined()
  })

  test('discovers nested dynamic skills below cwd', async () => {
    const nestedFile = join(tempDir, 'packages', 'sub', 'index.ts')
    const nestedSkillDir = join(tempDir, 'packages', 'sub', '.efrex', 'skills', 'nested-skill')
    mkdirSync(nestedSkillDir, { recursive: true })
    writeFileSync(
      join(nestedSkillDir, 'SKILL.md'),
      `---
description: Nested subpackage skill
---
Follow nested guidelines.
`,
      'utf8',
    )

    const dirs = await discoverSkillDirsForPaths([nestedFile], tempDir)
    expect(dirs).toEqual([join(tempDir, 'packages', 'sub', '.efrex', 'skills')])

    await addSkillDirectories(dirs)
    expect(getDynamicSkills().some(c => c.name === 'nested-skill')).toBe(true)
  })

  test('SkillTool validates, allows safe skills, executes, and renders UI', async () => {
    registerBundledSkill({
      name: 'demo-skill',
      description: 'Demo skill for testing',
      async getPromptForCommand(args) {
        return [{ type: 'text', text: `Demo instructions: ${args}` }]
      },
    })

    const ctx = createMockToolUseContext()

    const invalid = await SkillTool.validateInput!({ skill: 'missing-skill' }, ctx)
    expect(invalid.result).toBe(false)

    const valid = await SkillTool.validateInput!({ skill: 'demo-skill' }, ctx)
    expect(valid.result).toBe(true)

    const perm = await SkillTool.checkPermissions({ skill: 'demo-skill' }, ctx)
    expect(perm.behavior).toBe('allow')

    const result = await SkillTool.call(
      { skill: 'demo-skill', args: 'arg1' },
      ctx,
    )
    expect(result.data.success).toBe(true)
    expect(result.data.commandName).toBe('demo-skill')
    expect(result.newMessages && result.newMessages.length > 0).toBe(true)

    const useNode = renderToolUseMessage(
      { skill: 'demo-skill' },
      { commands: await getSkillToolCommands(tempDir) },
    )
    expect(useNode).toBe('demo-skill')

    const resultNode = renderToolResultMessage(result.data)
    expect(resultNode).toBeTruthy()
  })

  test('skill_listing attachment emits once and normalizes to system-reminder', async () => {
    registerBundledSkill({
      name: 'listed-skill',
      description: 'Visible in system reminder',
      async getPromptForCommand() {
        return [{ type: 'text', text: 'body' }]
      },
    })

    const ctx = createMockToolUseContext()
    const firstBatch = await getSkillListingAttachments(ctx)
    expect(firstBatch.length).toBe(1)
    expect(firstBatch[0]?.type).toBe('skill_listing')

    const apiMessages = normalizeAttachmentForAPI(firstBatch[0]!)
    expect(apiMessages.length).toBe(1)
    const content = apiMessages[0]?.message.content
    expect(typeof content).toBe('string')
    expect(content).toContain('<system-reminder>')
    expect(content).toContain('listed-skill')

    // Second call without new skills returns empty
    const secondBatch = await getSkillListingAttachments(ctx)
    expect(secondBatch.length).toBe(0)

    // After resetSentSkillNames, emits again
    resetSentSkillNames()
    const thirdBatch = await getSkillListingAttachments(ctx)
    expect(thirdBatch.length).toBe(1)
  })
})
