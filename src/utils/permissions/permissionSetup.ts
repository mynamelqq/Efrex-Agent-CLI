import { handlePlanModeTransition } from '../../bootstrap/state.js'
import type { ToolPermissionContext } from '../../Tool.js'
import type { PermissionRuleSource, PermissionRuleValue } from '../../types/permissions.js'
import { logForDebugging } from '../debug.js'

export function resetSessionBypass(context: ToolPermissionContext): ToolPermissionContext {
  if (context.mode !== 'bypassPermissions' && context.prePlanMode !== 'bypassPermissions') {
    return context
  }
  return {
    ...context,
    mode: context.mode === 'bypassPermissions' ? 'default' : context.mode,
    prePlanMode: undefined,
  }
}

export type DangerousPermissionInfo = {
  ruleValue: PermissionRuleValue
  source: PermissionRuleSource
  /** The permission rule formatted for display, e.g. "Bash(*)" or "Bash(python:*)" */
  ruleDisplay: string
  /** The source formatted for display, e.g. a file path or "--allowed-tools" */
  sourceDisplay: string
}

/**
 * Centralized plan-mode entry. Stashes the current mode as prePlanMode so
 * ExitPlanMode can restore it. When the user has opted in to auto mode,
 * auto semantics stay active during plan mode.
 */
export function prepareContextForPlanMode(
  context: ToolPermissionContext,
): ToolPermissionContext {
  const currentMode = context.mode
  if (currentMode === 'plan') return context
  logForDebugging(
    `[prepareContextForPlanMode] plain plan entry, prePlanMode=${currentMode}`,
    { level: 'info' },
  )
  return { ...context, prePlanMode: currentMode }
}
export function transitionPermissionMode(
  fromMode: string,
  toMode: string,
  context: ToolPermissionContext,
): ToolPermissionContext {
  if (fromMode === toMode) return context
  handlePlanModeTransition(fromMode, toMode)
  if (toMode === 'plan') return prepareContextForPlanMode(context)
  if (fromMode === 'plan') return { ...context, prePlanMode: undefined }
  return context
}
