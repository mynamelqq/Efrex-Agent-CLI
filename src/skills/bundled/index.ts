import { feature } from 'bun:bundle'
import { registerVerifySkill } from './verify.js'

/**
 * 初始化所有捆绑技能。
 * 在启动时调用以注册 CLI 附带的技能。
 *
 * 要添加新的捆绑技能：
 * 1. Create a new file in src/skills/bundled/ (e.g., myskill.ts)
 * 2. Export a register function that calls registerBundledSkill()
 * 3. 在这里导入并调用该函数
 */
export function initBundledSkills(): void {//提前注册的内置skill

  registerVerifySkill()

}
