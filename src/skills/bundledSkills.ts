import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import { constants as fsConstants } from 'fs'
import { mkdir, open } from 'fs/promises'
import { dirname, isAbsolute, join, normalize, sep as pathSep } from 'path'
import type { ToolUseContext } from '../Tool.js'
import type { Command } from '../types/command.js'
import { logForDebugging } from '../utils/debug.js'
import { getBundledSkillsRoot } from 'src/utils/permissions/filesystem.js'
/**
 * CLI 附带的捆绑技能的定义。
 * 这些是在启动时以编程方式注册的。
 */
export type BundledSkillDefinition = {
  name: string
  description: string
  aliases?: string[]
  whenToUse?: string
  argumentHint?: string
  allowedTools?: string[]
  model?: string
  disableModelInvocation?: boolean
  userInvocable?: boolean
  isEnabled?: () => boolean
  context?: 'inline' | 'fork'
  agent?: string
  /**
   * 首次调用时要提取到磁盘的其他参考文件。
   * 键是相对路径（正斜杠，没有“..”），值是内容。
   * 设置后，技能提示会以“此目录的基本目录”为前缀
   * Skill: <dir>" 行，以便模型可以按需读取/Grep 这些文件 —
   * 与基于磁盘的技能相同的合同。
   */
  files?: Record<string, string>
  getPromptForCommand: (
    args: string,
    context: ToolUseContext,
  ) => Promise<ContentBlockParam[]>
}
// 捆绑技能的内部注册表
const bundledSkills: Command[] = []
/**
 * Register a bundled skill that will be available to the model.
 * Call this at module initialization or in an init function.
 *
 * Bundled skills are compiled into the CLI binary and available to all users.
 * They follow the same pattern as registerPostSamplingHook() for internal features.
 */
export function registerBundledSkill(definition: BundledSkillDefinition): void {
  const { files } = definition//取出 Skill 附带的文件，比如脚本、模板、参考文档
//执行一个内置 Skill 时，先把它附带的文件释放到本地目录，再把目录信息加到提示词里。文件只释放一次，并发调用也共用同一次释放任务。
//文件只释放一次，并发调用也共用同一次释放任务。
  let skillRoot: string | undefined
  let getPromptForCommand = definition.getPromptForCommand
//先保存原来的提示词生成函数。如果 Skill 没有附带文件，就直接用原函数。
// 有文件时，进入下面的处理：
  if (files && Object.keys(files).length > 0) {
    skillRoot = getBundledSkillExtractDir(definition.name)//提取skill根目录
    // Closure-local memoization: extract once per process.
    // Memoize the promise (not the result) so concurrent callers await
    // the same extraction instead of racing into separate writes.
    let extractionPromise: Promise<string | null> | undefined//保存文件释放任务
    const inner = definition.getPromptForCommand//保存原函数，后面包装它时还要调用。
    getPromptForCommand = async (args, ctx) => {
      //第一次执行时启动释放任务，并立即保存 Promise；后续执行直接等待同一个 Promise。 即使两次调用同时发生，也不会重复写文件。
      extractionPromise ??= extractBundledSkillFiles(definition.name, files)//释放文件到磁盘
      const extractedDir = await extractionPromise//等文件释放完成，取得目录。
      const blocks = await inner(args, ctx)//调原函数生成提示词 blocks。
      if (extractedDir === null) return blocks
      return prependBaseDir(blocks, extractedDir)//否则通过 prependBaseDir 给提示词加上文件所在目录，让模型知道去哪里找 Skill 的资源
    }
  }

  const command: Command = {
    type: 'prompt',
    name: definition.name,
    description: definition.description,
    aliases: definition.aliases,
    hasUserSpecifiedDescription: true,
    allowedTools: definition.allowedTools ?? [],
    argumentHint: definition.argumentHint,
    whenToUse: definition.whenToUse,
    model: definition.model,
    disableModelInvocation: definition.disableModelInvocation ?? false,
    userInvocable: definition.userInvocable ?? true,
    contentLength: 0, // Not applicable for bundled skills
    source: 'bundled',
    loadedFrom: 'bundled',
    skillRoot,
    context: definition.context,
    agent: definition.agent,
    isEnabled: definition.isEnabled,
    isHidden: !(definition.userInvocable ?? true),
    progressMessage: 'running',
    getPromptForCommand,
  }
  bundledSkills.push(command)
}
/**
 * 获取所有已注册的捆绑技能。
 * 返回一个副本以防止外部突变。
 */
export function getBundledSkills(): Command[] {
  return [...bundledSkills]
}
/**
 * 清除捆绑技能注册表（用于测试）。
 */
export function clearBundledSkills(): void {
  bundledSkills.length = 0
}
/**
 * Deterministic extraction directory for a bundled skill's reference files.
 */
export function getBundledSkillExtractDir(skillName: string): string {
  return join(getBundledSkillsRoot(), skillName)
}

/**
 * 将捆绑技能的参考文件提取到磁盘，以便模型可以
 * 根据需要阅读/Grep 它们。第一次调用技能时延迟调用。
 *
 * 返回写入的目录，如果写入失败则返回 null（技能
 * 继续工作，只是没有基本目录前缀）。
 */
async function extractBundledSkillFiles(
  skillName: string,
  files: Record<string, string>,
): Promise<string | null> {
  const dir = getBundledSkillExtractDir(skillName)
  try {
    await writeSkillFiles(dir, files)//把skill的参考文件写道磁盘上
    return dir
  } catch (e) {
    logForDebugging(
      `Failed to extract bundled skill '${skillName}' to ${dir}: ${e instanceof Error ? e.message : String(e)}`,
    )
    return null
  }
}

async function writeSkillFiles(
  dir: string,
  files: Record<string, string>,
): Promise<void> {
  // 按父目录分组，因此我们对每个子树进行 mkdir 一次，然后写入。
  const byParent = new Map<string, [string, string][]>()
  for (const [relPath, content] of Object.entries(files)) {
    const target = resolveSkillFilePath(dir, relPath)
    const parent = dirname(target)
    const entry: [string, string] = [target, content]
    const group = byParent.get(parent)
    if (group) group.push(entry)
    else byParent.set(parent, [entry])
  }
  await Promise.all(
    [...byParent].map(async ([parent, entries]) => {
      await mkdir(parent, { recursive: true, mode: 0o700 })
      await Promise.all(entries.map(([p, c]) => safeWriteFile(p, c)))
    }),
  )
}
// The per-process nonce in getBundledSkillsRoot() is the primary defense
// against pre-created symlinks/dirs. Explicit 0o700/0o600 modes keep the
// nonce subtree owner-only even on umask=0, so an attacker who learns the
// nonce via inotify on the predictable parent still can't write into it.
// O_NOFOLLOW|O_EXCL is belt-and-suspenders (O_NOFOLLOW only protects the
// final component); we deliberately do NOT unlink+retry on EEXIST — unlink()
// follows intermediate symlinks too.
const O_NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0
// 在 Windows 上，使用字符串标志 — 数字 O_EXCL 可以通过 libuv 生成 EINVAL。
const SAFE_WRITE_FLAGS =
  process.platform === 'win32'
    ? 'wx'
    : fsConstants.O_WRONLY |
      fsConstants.O_CREAT |
      fsConstants.O_EXCL |
      O_NOFOLLOW

async function safeWriteFile(p: string, content: string): Promise<void> {
  const fh = await open(p, SAFE_WRITE_FLAGS, 0o600)
  try {
    await fh.writeFile(content, 'utf8')
  } finally {
    await fh.close()
  }
}
/** 规范并验证技能相关路径；抛出遍历。 */
function resolveSkillFilePath(baseDir: string, relPath: string): string {
  const normalized = normalize(relPath)
  if (
    isAbsolute(normalized) ||
    normalized.split(pathSep).includes('..') ||
    normalized.split('/').includes('..')
  ) {
    throw new Error(`bundled skill file path escapes skill dir: ${relPath}`)
  }
  return join(baseDir, normalized)
}
function prependBaseDir(
  blocks: ContentBlockParam[],
  baseDir: string,
): ContentBlockParam[] {
  const prefix = `Base directory for this skill: ${baseDir}\n\n`//想办法把这个路径传给模型，让模型可以按需读取/Grep 这些文件
  if (blocks.length > 0 && blocks[0]!.type === 'text') {
    return [
      { type: 'text', text: prefix + blocks[0]!.text },
      ...blocks.slice(1),
    ]
  }
  return [{ type: 'text', text: prefix }, ...blocks]
}
