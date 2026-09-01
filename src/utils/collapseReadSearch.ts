import { feature } from 'bun:bundle'
import type { UUID } from 'crypto'
import { findToolByName, type Tools } from '../Tool.js'
import { BASH_TOOL_NAME } from 'src/tools/BashTool/toolName.js'
import { FILE_EDIT_TOOL_NAME } from 'src/tools/FileEditTool/constants.js'
import { FILE_WRITE_TOOL_NAME } from 'src/tools/FileWriteTool/prompt.js'

import type {
  CollapsedReadSearchGroup,

} from '../types/message.js'
import { CollapsibleMessage, ContentItem, MessageContent } from 'packages/@ant/model-provider/src/types/index.js'
/**
 * 从 MessageContent 值安全地获取第一个内容项。
 * 对于字符串内容或空数组，返回未定义。
 */
function getFirstContentItem(//安全地获取第一个内容项。
  content: MessageContent | undefined,
): ContentItem | undefined {
  if (!content || typeof content === 'string') return undefined
  return content[0]
}
/**
 * 迭代对象（而不是字符串）的内容项。
 * 返回字符串内容的空数组。
 */
function getContentItems(content: MessageContent | undefined): ContentItem[] {
  if (!content || typeof content === 'string') return []
  return content
}
import { getDisplayPath } from './file.js'
import { isFullscreenEnvEnabled } from './fullscreen.js'
import { RenderableMessage } from 'src/package/message.js'
import { extractBashCommentLabel } from 'src/tools/BashTool/UI.js'
/* eslint-disable @typescript-eslint/no-require-imports */
const teamMemOps = null
const SNIP_TOOL_NAME =null

/**
 * 检查工具使用是搜索还是读取操作的结果。
 */
export type SearchOrReadResult = {
  isCollapsible: boolean
  isSearch: boolean
  isRead: boolean
  isList: boolean
  /** Task V2 mutations are collapsed into concise activity rows. */
  isTask?: boolean
  isREPL: boolean
  /** True if this is a Write/Edit targeting a memory file */
  isMemoryWrite: boolean
  /**
   * True for meta-operations that should be absorbed into a collapse group
   * without incrementing any count (Snip, ToolSearch). They remain visible
   * in verbose mode via the groupMessages iteration.
   */
  isAbsorbedSilently: boolean
  /** MCP server name when this is an MCP tool */
  mcpServerName?: string
  /** Bash command that is NOT a search/read (under fullscreen mode) */
  isBash?: boolean
}
/**
 * 从 tool_use 输入中提取主文件/目录路径。
 * 处理“file_path”（读/写/编辑）和“path”（Grep/Glob）。
 */
function getFilePathFromToolInput(toolInput: unknown): string | undefined {//一般读取工具都有路径 提取路径
  const input = toolInput as
    | { file_path?: string; path?: string; pattern?: string; glob?: string }
    | undefined
  return input?.file_path ?? input?.path
}

/**
 * 通过检查搜索工具的路径、模式和 glob 来检查搜索工具是否使用目标内存文件。
 */
function isMemorySearch(toolInput: unknown): boolean {
  const input = toolInput as
    | { path?: string; pattern?: string; glob?: string; command?: string }
    | undefined
  if (!input) {
    return false
  }
  // Check if the search path targets a memory file or directory (Grep/Glob tools)
//   if (input.path) {
//     if (isAutoManagedMemoryFile(input.path) || isMemoryDirectory(input.path)) {
//       return true
//     }
//   }
  // Check glob patterns that indicate memory file access
//   if (input.glob && isAutoManagedMemoryPattern(input.glob)) {
//     return true
//   }
  // For shell commands (bash grep/rg, PowerShell Select-String, etc.),
  // check if the command targets memory paths
//   if (input.command && isShellCommandTargetingMemory(input.command)) {
//     return true
//   }
  return false
}
/**
 * Check if a Write or Edit tool use targets a memory file and should be collapsed.
 */
function isMemoryWriteOrEdit(toolName: string, toolInput: unknown): boolean {
  if (toolName !== FILE_WRITE_TOOL_NAME && toolName !== FILE_EDIT_TOOL_NAME) {
    return false
  }
  // This port does not currently have the upstream memory-file detector.
  // A file_path alone does NOT make a Write/Edit a memory operation: treating
  // every write as collapsible creates a zero-count group that renders null,
  // hiding normal writes such as Write(efrex.md) from the terminal UI.
  void toolInput
  return false
}
// ~5 lines × ~60 cols. Generous static cap — the renderer lets Ink wrap.
const MAX_HINT_CHARS = 300

/**
 * 为 ⎿ 提示格式化 bash 命令。删除空行，折叠运行
 * 内联空白，然后限制总长度。换行符被保留，因此
 * 渲染器可以在 ⎿ 下缩进连续行。
 */
function commandAsHint(command: string): string {
  const cleaned =
    '$ ' +
    command
      .split('\n')
      .map(l => l.replace(/\s+/g, ' ').trim())
      .filter(l => l !== '')
      .join('\n')
  return cleaned.length > MAX_HINT_CHARS
    ? cleaned.slice(0, MAX_HINT_CHARS - 1) + '…'
    : cleaned
}
/**
 * 使用工具的 isSearchOrReadCommand 方法检查工具是否是搜索/读取操作。
 * 还将内存文件的写入/编辑视为可折叠。
 * 返回有关是搜索还是读取操作的详细信息。
 */
export function getToolSearchOrReadInfo(///哪些操作可以折叠
  toolName: string,
  toolInput: unknown,
  tools: Tools,
): SearchOrReadResult {

  if (toolName === 'TaskCreate' || toolName === 'TaskUpdate') {
    return {
      isCollapsible: true,
      isSearch: false,
      isRead: false,
      isList: false,
      isTask: true,
      isREPL: false,
      isMemoryWrite: false,
      isAbsorbedSilently: false,
    }
  }

  // 内存文件写入/编辑是可折叠的
  if (isMemoryWriteOrEdit(toolName, toolInput)) {//文件编辑和写入工具
    return {
      isCollapsible: true,
      isSearch: false,
      isRead: false,
      isList: false,
      isREPL: false,
      isMemoryWrite: true,
      isAbsorbedSilently: false,
    }
  }
  // 回退到 REPL 原语：在 REPL 模式下，Bash/Read/Grep/等。是
  // 从执行工具列表中删除，但 REPL 将它们作为虚拟工具发出
  // 消息。如果没有后备，他们会返回 isCollapsible: false 和
  // 从摘要行消失。
  const tool =
    findToolByName(tools, toolName)
  if (!tool?.isSearchOrReadCommand) {
    return {
      isCollapsible: false,
      isSearch: false,
      isRead: false,
      isList: false,
      isREPL: false,
      isMemoryWrite: false,
      isAbsorbedSilently: false,
    }
  }
  // 该工具的 isSearchOrReadCommand 方法通过 safeParse 处理其自己的输入验证，
  // 因此传递原始输入是安全的。类型断言是必要的，因为 Tool[] 使用
  // 默认泛型需要 { [x: string]: any }，但我们在运行时收到未知。
  const result = tool.isSearchOrReadCommand(
    toolInput as { [x: string]: unknown },
  )
  const isList = result.isList ?? false
  const isCollapsible = result.isSearch || result.isRead || isList
  // Under fullscreen mode, non-search/read Bash commands are also collapsible
  // as their own category — "Ran N bash commands" instead of breaking the group.
  return {
    isCollapsible:
      isCollapsible ||
      (isFullscreenEnvEnabled() ? toolName === BASH_TOOL_NAME : false),
    isSearch: result.isSearch,
    isRead: result.isRead,
    isList,
    isREPL: false,
    isMemoryWrite: false,
    isAbsorbedSilently: false,
    ...(tool.isMcp && { mcpServerName: tool.mcpInfo?.serverName }),
    isBash: isFullscreenEnvEnabled()
      ? !isCollapsible && toolName === BASH_TOOL_NAME
      : undefined,
  }
}
/**
 * 类型谓词：检查消息是否是可折叠工具的工具结果。
 * 如果消息中的所有工具结果均针对跟踪的可折叠工具，则返回 true。
 */
function isCollapsibleToolResult(
  msg: RenderableMessage,
  collapsibleToolUseIds: Set<string>,
): msg is CollapsibleMessage {
  if (msg.type === 'user') {
    const contentItems = getContentItems(msg.message?.content)
    const toolResults = contentItems.filter(
      (c): c is ContentItem & { type: 'tool_result'; tool_use_id: string } =>
        c.type === 'tool_result',
    )
    // Only return true if there are tool results AND all of them are for collapsible tools
    return (
      toolResults.length > 0 &&
      toolResults.every(r => collapsibleToolUseIds.has(r.tool_use_id))
    )
  }
  return false
}

/**
 * 从一条消息中获取所有工具使用 ID（处理分组工具使用）。
 */
function getToolUseIdsFromMessage(msg: RenderableMessage): string[] {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    if (content && content.type === 'tool_use') {
      return [(content as { id: string }).id]
    }
  }
  if (msg.type === 'grouped_tool_use') {
    return msg.messages
      .map(m => {
        const content = getFirstContentItem(m.message?.content)
        if (!content) return ''
        return content.type === 'tool_use' ? (content as { id: string }).id : ''
      })
      .filter(Boolean)
  }
  return []
}

/**
 * Check if a message is assistant text that should break a group.
 */
function isTextBreaker(msg: RenderableMessage): boolean {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    if (
      content &&
      content.type === 'text' &&
      (content as { type: 'text'; text: string }).text.trim().length > 0
    ) {
      return true
    }
  }
  return false
}

/**
 * Check if a message should be skipped (not break the group, just passed through).
 * This includes thinking blocks, redacted thinking, attachments, etc.
 */
function shouldSkipMessage(msg: RenderableMessage): boolean {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    // Skip thinking blocks and other non-text, non-tool content
    if (
      content &&
      (content.type === 'thinking' || content.type === 'redacted_thinking')
    ) {
      return true
    }
  }
  // Skip attachment messages
  if (msg.type === 'attachment') {
    return true
  }
  // Skip system messages
  if (msg.type === 'system') {
    return true
  }
  return false
}
/**
 * 获取工具名称、输入以及从消息中搜索/读取信息（如果是可折叠工具使用）。
 * 如果消息不是可折叠工具使用的，则返回 null。
 */
function getCollapsibleToolInfo(
  msg: RenderableMessage,
  tools: Tools,
): {
  name: string
  input: unknown
  isSearch: boolean
  isRead: boolean
  isList: boolean
  isTask?: boolean
  isREPL: boolean
  isMemoryWrite: boolean
  isAbsorbedSilently: boolean
  mcpServerName?: string
  isBash?: boolean
} | null {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    if (!content) return null
    const info = getSearchOrReadFromContent(
      content as { type: string; name?: string; input?: unknown },
      tools,
    )
    if (info && content.type === 'tool_use') {
      const toolUse = content as {
        type: 'tool_use'
        name: string
        input: unknown
      }
      return { name: toolUse.name, input: toolUse.input, ...info }
    }
  }
  if (msg.type === 'grouped_tool_use') {
    // For grouped tool uses, check the first message's input
    const firstContent = getFirstContentItem(msg.messages[0]?.message?.content)
    const firstToolUse = firstContent as
      | { type: string; input?: unknown }
      | undefined
    const info = getSearchOrReadFromContent(
      firstToolUse
        ? { type: 'tool_use', name: msg.toolName, input: firstToolUse.input }
        : undefined,
      tools,
    )
    if (info && firstContent && firstContent.type === 'tool_use') {
      return { name: msg.toolName, input: firstToolUse?.input, ...info }
    }
  }
  return null
}

/**
 * 检查 tool_use 内容块是否是搜索/读取操作。
 * 如果是可折叠搜索/读取，则返回 { isSearch, isRead, isREPL }，否则返回 null。
 */
export function getSearchOrReadFromContent(
  content: { type: string; name?: string; input?: unknown } | undefined,
  tools: Tools,
): {
  isSearch: boolean
  isRead: boolean
  isList: boolean
  isTask?: boolean
  isREPL: boolean
  isMemoryWrite: boolean
  isAbsorbedSilently: boolean
  mcpServerName?: string
  isBash?: boolean
} | null {
  if (content?.type === 'tool_use' && content.name) {
    const info = getToolSearchOrReadInfo(content.name, content.input, tools)
    if (info.isCollapsible || info.isREPL) {//如果是可折叠的才返回
      return {
        isSearch: info.isSearch,
        isRead: info.isRead,
        isList: info.isList,
        isTask: info.isTask,
        isREPL: info.isREPL,
        isMemoryWrite: info.isMemoryWrite,
        isAbsorbedSilently: info.isAbsorbedSilently,
        mcpServerName: info.mcpServerName,
        isBash: info.isBash,
      }
    }
  }
  return null
}

/**
 * 检查工具是否是搜索/读取操作（为了向后兼容）。
 */
function isToolSearchOrRead(
  toolName: string,
  toolInput: unknown,
  tools: Tools,
): boolean {
  return getToolSearchOrReadInfo(toolName, toolInput, tools).isCollapsible
}



type GroupAccumulator = {
  messages: CollapsibleMessage[]
  searchCount: number
  readFilePaths: Set<string>
  // Count of read operations that don't have file paths (e.g., Bash cat commands)
  readOperationCount: number
  // Count of directory-listing operations (ls, tree, du)
  listCount: number
  taskToolCount: number
  toolUseIds: Set<string>
  // Memory file operation counts (tracked separately from regular counts)
  memorySearchCount: number
  memoryReadFilePaths: Set<string>
  memoryWriteCount: number
  // Team memory file operation counts (tracked separately)
  teamMemorySearchCount?: number
  teamMemoryReadFilePaths?: Set<string>
  teamMemoryWriteCount?: number
  // Non-memory search patterns for display beneath the collapsed summary
  nonMemSearchArgs: string[]
  /** Most recently added non-memory operation, pre-formatted for display */
  latestDisplayHint: string | undefined
  // MCP tool calls (tracked separately so display says "Queried slack" not "Read N files")
  mcpCallCount?: number
  mcpServerNames?: Set<string>
  // Bash commands that aren't search/read (tracked separately for "Ran N bash commands")
  bashCount?: number
  // Bash tool_use_id → command string, so tool results can be scanned for
  // commit SHAs / PR URLs (surfaced as "committed abc123, created PR #42")
  bashCommands?: Map<string, string>
  pushes?: { branch: string }[]
  gitOpBashCount?: number
  // PreToolUse hook timing absorbed from hook summary messages
  hookTotalMs: number
  hookCount: number
  // relevant_memories attachments absorbed into this group (auto-injected
  // memories, not explicit Read calls). Paths mirrored into readFilePaths +
  // memoryReadFilePaths so the inline "recalled N memories" text is accurate.
  relevantMemories?: { path: string; content: string; mtimeMs: number }[]
}

function createEmptyGroup(): GroupAccumulator {//创建一个空的组累加器
  const group: GroupAccumulator = {
    messages: [],
    searchCount: 0,
    readFilePaths: new Set(),
    readOperationCount: 0,
    listCount: 0,
    taskToolCount: 0,
    toolUseIds: new Set(),
    memorySearchCount: 0,
    memoryReadFilePaths: new Set(),
    memoryWriteCount: 0,
    nonMemSearchArgs: [],
    latestDisplayHint: undefined,
    hookTotalMs: 0,
    hookCount: 0,
  }

  group.mcpCallCount = 0
  group.mcpServerNames = new Set()
  if (isFullscreenEnvEnabled()) {
    group.bashCount = 0
    group.bashCommands = new Map()
    group.pushes = []
    group.gitOpBashCount = 0
  }
  return group
}
function createCollapsedGroup(
  group: GroupAccumulator,
): CollapsedReadSearchGroup {
  const firstMsg = group.messages[0]!
  // 当存在基于文件路径的读取时，仅使用唯一文件计数 (Set.size)。
  // 在顶部添加 bash 操作计数会重复计数 -例如Read(README.md) 后跟 Bash(wc -l README.md) 应仍显示为 1 个文件，而不是 2 个文件。
  // 仅当没有文件路径读取时才回退到操作计数（仅限 bash）。
  const totalReadCount =
    group.readFilePaths.size > 0
      ? group.readFilePaths.size
      : group.readOperationCount//仅限bash命令
  // memoryReadFilePaths ⊆ readFilePaths（均由 Read 工具调用填充），
  // 因此可以安全地从下面的 readCount 处的totalReadCount 中减去该计数。
  // 吸收的相关内存附件不在 readFilePaths 中 -在减法之后单独添加，因此 readCount 保持正确。
  const toolMemoryReadCount = group.memoryReadFilePaths.size
  const memoryReadCount =
    toolMemoryReadCount + (group.relevantMemories?.length ?? 0)
  // Non-memory read file paths: exclude memory and team memory paths
  const teamMemReadPaths = feature('TEAMMEM')
    ? group.teamMemoryReadFilePaths
    : undefined
  const nonMemReadFilePaths = [...group.readFilePaths].filter(
    p =>
      !group.memoryReadFilePaths.has(p) && !(teamMemReadPaths?.has(p) ?? false),
  )
  const teamMemSearchCount = feature('TEAMMEM')
    ? (group.teamMemorySearchCount ?? 0)
    : 0
  const teamMemReadCount = feature('TEAMMEM')
    ? (group.teamMemoryReadFilePaths?.size ?? 0)
    : 0
  const teamMemWriteCount = feature('TEAMMEM')
    ? (group.teamMemoryWriteCount ?? 0)
    : 0
  const result: CollapsedReadSearchGroup = {
    type: 'collapsed_read_search',
    // Subtract memory + team memory counts so regular counts only reflect non-memory operations
    searchCount: Math.max(
      0,
      group.searchCount - group.memorySearchCount - teamMemSearchCount,
    ),
    readCount: Math.max(
      0,
      totalReadCount - toolMemoryReadCount - teamMemReadCount,
    ),
    listCount: group.listCount,
    taskToolCount: group.taskToolCount,
    // REPL operations are intentionally not collapsed (see isCollapsible: false at line 32),
    // so replCount in collapsed groups is always 0. The replCount field is kept for
    // sub-agent progress display in AgentTool/UI.tsx which has a separate code path.
    replCount: 0,
    memorySearchCount: group.memorySearchCount,
    memoryReadCount,
    memoryWriteCount: group.memoryWriteCount,
    readFilePaths: nonMemReadFilePaths,
    searchArgs: group.nonMemSearchArgs,
    latestDisplayHint: group.latestDisplayHint,
    messages: group.messages,
    displayMessage: firstMsg,
    uuid: `collapsed-${firstMsg.uuid}` as UUID,
    timestamp: firstMsg.timestamp,
  }

  if ((group.mcpCallCount ?? 0) > 0) {
    result.mcpCallCount = group.mcpCallCount
    result.mcpServerNames = [...(group.mcpServerNames ?? [])]
  }
  if (isFullscreenEnvEnabled()) {
    if ((group.bashCount ?? 0) > 0) {
      result.bashCount = group.bashCount
      result.gitOpBashCount = group.gitOpBashCount
    }
    if ((group.pushes?.length ?? 0) > 0) result.pushes = group.pushes
  }
  if (group.hookCount > 0) {
    result.hookTotalMs = group.hookTotalMs
    result.hookCount = group.hookCount
  }
  if (group.relevantMemories && group.relevantMemories.length > 0) {
    result.relevantMemories = group.relevantMemories
  }
  return result
}
/**
 * Get all tool use IDs from a collapsed read/search group.
 */
export function getToolUseIdsFromCollapsedGroup(
  message: CollapsedReadSearchGroup,
): string[] {
  const ids: string[] = []
  for (const msg of message.messages) {
    ids.push(...getToolUseIdsFromMessage(msg))
  }
  return ids
}

/**
 * 从消息中的读取工具输入中提取文件路径。
 * 返回文件路径数组（如果在一个分组消息中多次读取同一文件，则可能有重复项）。
 */
function getFilePathsFromReadMessage(msg: RenderableMessage): string[] {
  const paths: string[] = []

  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    if (content && content.type === 'tool_use') {
      const input = (content as { input: unknown }).input as
        | { file_path?: string }
        | undefined
      if (input?.file_path) {
        paths.push(input.file_path)
      }
    }
  } else if (msg.type === 'grouped_tool_use') {
    for (const m of msg.messages) {
      const content = getFirstContentItem(m.message?.content)
      if (content && content.type === 'tool_use') {
        const input = (content as { input: unknown }).input as
          | { file_path?: string }
          | undefined
        if (input?.file_path) {
          paths.push(input.file_path)
        }
      }
    }
  }

  return paths
}
/**
 * 检查消息是否是不可折叠的工具，应破坏组。
 * 这包括编辑、写入等工具的使用。
 */
function isNonCollapsibleToolUse(
  msg: RenderableMessage,
  tools: Tools,
): boolean {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    if (
      content &&
      content.type === 'tool_use' &&
      !isToolSearchOrRead(
        (content as { name: string }).name,
        (content as { input: unknown }).input,
        tools,
      )
    ) {
      return true
    }
  }
  if (msg.type === 'grouped_tool_use') {
    const firstContent = getFirstContentItem(msg.messages[0]?.message?.content)
    if (
      firstContent &&
      firstContent.type === 'tool_use' &&
      !isToolSearchOrRead(
        msg.toolName,
        (firstContent as { input: unknown }).input,
        tools,
      )
    ) {
      return true
    }
  }
  return false
}
/**
 * 类型谓词：检查消息是否是可折叠工具使用的。
 */
function isCollapsibleToolUse(
  msg: RenderableMessage,
  tools: Tools,
): msg is CollapsibleMessage {
  if (msg.type === 'assistant') {
    const content = getFirstContentItem(msg.message?.content)
    return (
      content !== undefined &&
      content.type === 'tool_use' &&
      isToolSearchOrRead(
        (content as { name: string }).name,
        (content as { input: unknown }).input,
        tools,
      )
    )
  }
  if (msg.type === 'grouped_tool_use') {
    const firstContent = getFirstContentItem(msg.messages[0]?.message?.content)
    return (
      firstContent !== undefined &&
      firstContent.type === 'tool_use' &&
      isToolSearchOrRead(
        msg.toolName,
        (firstContent as { input: unknown }).input,
        tools,
      )
    )
  }
  return false
}
/**
 * Count the number of tool uses in a message (handles grouped tool uses).
 */
function countToolUses(msg: RenderableMessage): number {
  if (msg.type === 'grouped_tool_use') {
    return msg.messages.length
  }
  return 1
}
/**
 * 将连续的读取/搜索操作折叠到摘要组中。
 *
 * Rules:
 * -对连续搜索/读取工具的使用进行分组（Grep、Glob、Read 和 Bash 搜索/读取命令）
 * -将其相应的工具结果包含在组中
 * -当出现辅助文本时打破分组
 */
export function collapseReadSearchGroups(
  messages: RenderableMessage[],//输入当前的消息
  tools: Tools,
): RenderableMessage[] {
  const result: RenderableMessage[] = []//结果数组
  let currentGroup = createEmptyGroup()//创建一个空的组累加器
  let deferredSkippable: RenderableMessage[] = []//需要阻挡跳过的消息

  function flushGroup(): void {//内部函数 刷新入盘用
    if (currentGroup.messages.length === 0) {
      return
    }
    result.push(createCollapsedGroup(currentGroup))//把当前组累加器转换为折叠组并推入结果数组
    for (const deferred of deferredSkippable) {//需要跳过的就直接推入 
      result.push(deferred)
    }
    deferredSkippable = []
    currentGroup = createEmptyGroup()//情空
  }

  for (const msg of messages) {//遍历输入消息
    if (isCollapsibleToolUse(msg, tools)) {//如果是需要折叠的工具调用
      // This is a collapsible tool use - type predicate narrows to CollapsibleMessage
      const toolInfo = getCollapsibleToolInfo(msg, tools)!//具体消息 比如是否读取 搜索

      if (toolInfo.isTask) {
        currentGroup.taskToolCount += countToolUses(msg)
      } else if (toolInfo.isMemoryWrite) {//
        // Memory file write/edit — check if it's team memory
        const count = countToolUses(msg)

      } else if (toolInfo.isAbsorbedSilently) {
        // Snip/ToolSearch 默默地吸收了——没有计数，没有摘要文本。
        // 在默认视图中隐藏，但仍以详细模式显示
        // (Ctrl+O) 通过 CollapsedReadSearchContent 中的 groupMessages 迭代。
      } else if (toolInfo.mcpServerName) {//如果mcpservername存在 说明是mcp的搜索读取
        // MCP 搜索/读取 — 单独计数，因此摘要显示
        // “查询松弛 N 次”而不是“读取 N 个文件”。
        const count = countToolUses(msg)
        currentGroup.mcpCallCount = (currentGroup.mcpCallCount ?? 0) + count
        currentGroup.mcpServerNames?.add(toolInfo.mcpServerName)
        const input = toolInfo.input as { query?: string } | undefined
        if (input?.query) {
          currentGroup.latestDisplayHint = `"${input.query}"`
        }
      } else if (isFullscreenEnvEnabled() && toolInfo.isBash) {//全屏的bash情况下操作不同
        // Non-search/read Bash command — counted separately so the summary
        // says "Ran N bash commands" instead of breaking the group.
        const count = countToolUses(msg)
        currentGroup.bashCount = (currentGroup.bashCount ?? 0) + count
        const input = toolInfo.input as { command?: string } | undefined
        if (input?.command) {
          // Prefer the stripped `# comment` if present (it's what Claude wrote
          // for the human — same trigger as the comment-as-label tool-use render).
          currentGroup.latestDisplayHint =
            extractBashCommentLabel(input.command) ??
            commandAsHint(input.command)
          // Remember tool_use_id → command so the result (arriving next) can
          // be scanned for commit SHA / PR URL.
          for (const id of getToolUseIdsFromMessage(msg)) {
            currentGroup.bashCommands?.set(id, input.command)
          }
        }
      } else if (toolInfo.isList) {//如果bash命令有ls、tree、du等目录列表命令，则单独计数，以便摘要显示
        // Directory-listing bash commands (ls, tree, du) — counted separately
        // so the summary says "Listed N directories" instead of "Read N files".
        currentGroup.listCount += countToolUses(msg)
        const input = toolInfo.input as { command?: string } | undefined
        if (input?.command) {
          currentGroup.latestDisplayHint = commandAsHint(input.command)
        }
      } else if (toolInfo.isSearch) {//如果搜索
        // Use the isSearch flag from the tool to properly categorize bash search commands
        const count = countToolUses(msg)//是否是合成消息 有就返回合成消息计数
        currentGroup.searchCount += count
        // Check if the search targets memory files (via path or glob pattern)
        if (isMemorySearch(toolInfo.input)) {
          currentGroup.memorySearchCount += count
        } else {//
          // Regular (non-memory) search — collect pattern for display
          const input = toolInfo.input as { pattern?: string } | undefined
          if (input?.pattern) {
            currentGroup.nonMemSearchArgs.push(input.pattern)
            currentGroup.latestDisplayHint = `"${input.pattern}"`
          }
        }
      } else {//读取
        // 对于读取，跟踪唯一文件路径而不是计算操作
        const filePaths = getFilePathsFromReadMessage(msg)
        for (const filePath of filePaths) {
          currentGroup.readFilePaths.add(filePath)//当前这组加入去重集合
          {
            // Non-memory file read — update display hint
            currentGroup.latestDisplayHint = getDisplayPath(filePath)
          }
        }
        // 如果没有找到文件路径（例如，Bash 读取命令，如 ls、cat），则对操作进行计数
        if (filePaths.length === 0) {
          currentGroup.readOperationCount += countToolUses(msg)
          // Use the Bash command as the display hint (truncated for readability)
          const input = toolInfo.input as { command?: string } | undefined
          if (input?.command) {
            currentGroup.latestDisplayHint = commandAsHint(input.command)
          }
        }
      }

      // 跟踪工具使用 ID 来匹配结果
      for (const id of getToolUseIdsFromMessage(msg)) {
        currentGroup.toolUseIds.add(id)
      }

      currentGroup.messages.push(msg)
    } else if (isCollapsibleToolResult(msg, currentGroup.toolUseIds)) {//如果是可折叠的工具结果
      currentGroup.messages.push(msg)
      // Scan bash results for commit SHAs / PR URLs to surface in the summary
      if (isFullscreenEnvEnabled() && currentGroup.bashCommands?.size) {
      }
    } else if (
      currentGroup.messages.length > 0 &&
      msg.type === 'attachment' &&
      msg.attachment.type === 'relevant_memories'
    ) {
      // Absorb auto-injected memory attachments so "recalled N memories"
      // renders inline with "ran N bash commands" instead of as a separate
      // ⏺ block. Do NOT add paths to readFilePaths/memoryReadFilePaths —
      // that would poison the readOperationCount fallback (bash-only reads
      // have no paths; adding memory paths makes readFilePaths.size > 0 and
      // suppresses the fallback). createCollapsedGroup adds .length to
      // memoryReadCount after the readCount subtraction instead.
      currentGroup.relevantMemories ??= []
      currentGroup.relevantMemories.push(...(msg.attachment.memories ?? []))
    } else if (shouldSkipMessage(msg)) {//如果是应该跳过的信息
      // 不要刷新群组中可跳过的消息（想法、附件、系统）
      // 如果组正在进行中，则将这些消息推迟到折叠组之后输出
      // 这保留了折叠徽章出现在第一次使用工具的位置的视觉顺序，而不是被插入的可跳过消息所取代。
      // 例外：即使在组中，nested_memory 附件也会被推送，因此
      // ⎿ 加载的行紧密地聚集在一起，而不是被徽章的 marginTop 分开。
      if (
        currentGroup.messages.length > 0 &&
        !(msg.type === 'attachment' && msg.attachment.type === 'nested_memory')
      ) {
        deferredSkippable.push(msg)
      } else {
        result.push(msg)
      }
    } else if (isTextBreaker(msg)) {//文本块消息 助手消息打破 累计的群组直接刷新
      // 助理发短信打破群体
      flushGroup()
      result.push(msg)
    } else if (isNonCollapsibleToolUse(msg, tools)) {
      // Non-collapsible tool use breaks the group
      flushGroup()
      result.push(msg)
    } else {
      // User messages with non-collapsible tool results break the group
      flushGroup()
      result.push(msg)
    }
  }

  flushGroup()
  return result
}
