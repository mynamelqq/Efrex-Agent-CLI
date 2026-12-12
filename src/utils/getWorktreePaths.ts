import { sep } from 'path'
import { execFileNoThrowWithCwd } from './execFileNoThrow.js'
import { gitExe } from './git.js'

/**
 * Returns the paths of all worktrees for the current git repository.
 * If git is not available, not in a git repo, or only has one worktree,
 * returns an empty array.
 *
 * This version includes analytics tracking and uses the CLI's gitExe()
 * resolver. For a portable version without CLI deps, use
 * getWorktreePathsPortable().
 *
 * @param cwd Directory to run the command from
 * @returns Array of absolute worktree paths
 */
export async function getWorktreePaths(cwd: string): Promise<string[]> {
  const startTime = Date.now()

  const { stdout, code } = await execFileNoThrowWithCwd(//输出当前仓库的工作树路径 每行一个属性的机器可读格式，方便程序（如脚本、自动化工具）提取数据
    gitExe(),
    ['worktree', 'list', '--porcelain'],
    {
      cwd,
      preserveOutputOnError: false,
    },
  )

  const durationMs = Date.now() - startTime

  if (code !== 0) {

    return []
  }

  // Parse porcelain output - lines starting with "worktree " contain paths
  // Example:
  // worktree /Users/foo/repo
  // HEAD abc123
  // branch refs/heads/main
  //
  // worktree /Users/foo/repo-wt1
  // HEAD def456
  // branch refs/heads/feature
  const worktreePaths = stdout
    .split('\n')//分隔
    .filter(line => line.startsWith('worktree '))//过滤worktree开头的行
    .map(line => line.slice('worktree '.length).normalize('NFC'))//提取路径并标准化为NFC形式  变成路径数组


  // Sort worktrees: current worktree first, then alphabetically
  const currentWorktree = worktreePaths.find(//当前的工作树路径是当前工作目录的路径，或者当前工作目录是工作树路径的子目录
    path => cwd === path || cwd.startsWith(path + sep),
  )
  const otherWorktrees = worktreePaths//其他工作树路径
    .filter(path => path !== currentWorktree)
    .sort((a, b) => a.localeCompare(b))

  return currentWorktree ? [currentWorktree, ...otherWorktrees] : otherWorktrees
}
