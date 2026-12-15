import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { normalizeReference } from './skill-references'
import type { AgentId, InstallMode, SkillFileWrite, SkillInput } from '#shared/types'
import { agentDir, assertAgentId, assertSkillId, slugify } from './agents'
import { serializeSkillFile } from './skill-file'

/**
 * Places a skill directory into an agent directory.
 * - `copy` duplicates the directory.
 * - `symlink` links to the source, which is how global skills are shared.
 * Existing targets are replaced when `overwrite` is true.
 */
export function placeSkill(sourceDir: string, targetAgent: AgentId, id: string, mode: InstallMode = 'copy', overwrite = false): string {
  const target = join(agentDir(targetAgent), assertSkillId(id))
  if (existsSync(target) || isSymlink(target)) {
    if (!overwrite) {
      throw createError({ statusCode: 409, statusMessage: `${id} already exists in ${targetAgent}` })
    }
    rmSync(target, { recursive: true, force: true })
  }
  mkdirSync(dirname(target), { recursive: true })
  if (mode === 'symlink') {
    symlinkSync(relative(dirname(target), sourceDir), target, 'dir')
  } else {
    cpSync(sourceDir, target, { recursive: true, dereference: true })
  }
  return target
}

export function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

/** Removes a skill from an agent directory. Symlinks are unlinked, copies deleted. */
export function removeSkill(agent: AgentId, id: string): boolean {
  const target = join(agentDir(assertAgentId(agent)), assertSkillId(id))
  if (!existsSync(target) && !isSymlink(target)) return false
  rmSync(target, { recursive: true, force: true })
  return true
}

/**
 * Writes a SKILL.md into an existing skill directory without destroying its
 * other files (scripts, references, assets).
 */
function writeSkillFile(dir: string, file: string): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'), file, 'utf8')
}

/**
 * Applies supporting files (references, scripts, assets) to a skill folder.
 * Existing files are never removed unless the write explicitly omits content.
 * Paths are validated so a write can never leave the skill folder.
 */
export function applySkillFiles(skillDir: string, writes: SkillFileWrite[] | undefined): void {
  if (!writes?.length) return
  for (const write of writes) {
    const relativePath = normalizeReference(write.path)
    if (!relativePath) {
      throw createError({ statusCode: 400, statusMessage: `Invalid file path: ${write.path}` })
    }
    if (relativePath === 'SKILL.md') continue // SKILL.md is written by saveSkill
    const full = join(skillDir, relativePath)
    if (write.content === undefined) {
      rmSync(full, { force: true })
      // prune empty parent folders inside the skill
      let parent = dirname(full)
      while (parent.startsWith(skillDir + '/') && existsSync(parent) && readdirSync(parent).length === 0) {
        rmSync(parent, { recursive: true, force: true })
        parent = dirname(parent)
      }
      continue
    }
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, write.content, 'utf8')
  }
}

/**
 * Creates or updates a skill in every requested target.
 * The global store is written first and agent targets are symlinked to it
 * when the global target is selected. Without the global target the skill is
 * copied into each agent directory.
 */
export function saveSkill(input: SkillInput, existing?: { agent: AgentId, id: string }): { id: string, agents: AgentId[] } {
  const id = existing?.id ?? assertSkillId(input.id ?? slugify(input.name))
  const targets = [...new Set(input.targets)].map(assertAgentId)
  if (!targets.length) {
    throw createError({ statusCode: 400, statusMessage: 'Select at least one target' })
  }

  const frontmatter: Record<string, unknown> = {
    name: input.name.trim(),
    description: input.description.trim(),
    ...input.frontmatter
  }
  const file = serializeSkillFile({ frontmatter, content: input.content, tags: input.tags })

  if (targets.includes('global')) {
    const globalPath = join(agentDir('global'), id)
    writeSkillFile(globalPath, file)
    applySkillFiles(globalPath, input.files)
    for (const agent of targets) {
      if (agent === 'global') continue
      placeSkill(globalPath, agent, id, 'symlink', true)
    }
    return { id, agents: targets }
  }

  const [primary, ...rest] = targets as [AgentId, ...AgentId[]]
  const primaryDir = join(agentDir(primary), id)
  writeSkillFile(primaryDir, file)
  applySkillFiles(primaryDir, input.files)
  for (const agent of rest) {
    placeSkill(primaryDir, agent, id, 'copy', true)
  }
  return { id, agents: targets }
}

/** Copies a skill (with its extra files) to other agents. */
export function syncSkill(id: string, from: AgentId, targets: AgentId[], mode: InstallMode = 'copy', overwrite = false): AgentId[] {
  assertSkillId(id)
  const source = join(agentDir(assertAgentId(from)), id)
  if (!existsSync(source)) {
    throw createError({ statusCode: 404, statusMessage: `${id} does not exist in ${from}` })
  }
  const sourceReal = realpathSync(source)
  const done: AgentId[] = []
  for (const target of targets) {
    if (target === from) continue
    const targetPath = join(agentDir(assertAgentId(target)), id)
    if (existsSync(targetPath) || isSymlink(targetPath)) {
      if (!overwrite) {
        throw createError({ statusCode: 409, statusMessage: `${id} already exists in ${target}` })
      }
      if (isSymlink(targetPath) && realpathSync(targetPath) === sourceReal) continue
    }
    placeSkill(source, target, id, mode, overwrite)
    done.push(target)
  }
  return done
}

/** Reads the raw SKILL.md of a skill. */
export function readSkillSource(agent: AgentId, id: string): { raw: string, dir: string } | null {
  const dir = join(agentDir(agent), id)
  const file = join(dir, 'SKILL.md')
  if (!existsSync(file)) return null
  return { raw: readFileSync(file, 'utf8'), dir }
}

export function ensureGlobalStore(): void {
  mkdirSync(agentDir('global'), { recursive: true })
}
