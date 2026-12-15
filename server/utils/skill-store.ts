import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { AgentId, SkillDetail, SkillSummary } from '#shared/types'
import { AGENTS, agentDir, skillPath } from './agents'
import { parseSkillFile, publicFrontmatter } from './skill-file'
import { resolveReferences } from './skill-references'

/** Ignored when walking skill directories. */
const IGNORED = new Set(['.git', 'node_modules', '.DS_Store'])

export function readSkillDetail(agent: AgentId, id: string): SkillDetail | null {
  const path = skillPath(agent, id)
  if (!existsSync(path)) return null

  const stat = lstatSync(path)
  let resolved: string
  try {
    resolved = stat.isSymbolicLink() ? realpathSync(path) : path
  } catch {
    return null // dangling symlink
  }
  const file = join(resolved, 'SKILL.md')
  if (!existsSync(file)) return null

  const parsed = parseSkillFile(readFileSync(file, 'utf8'))
  const files = listFiles(resolved)
  const references = resolveReferences(parsed.content, resolved)
  const { size, updatedAt } = measure(resolved)

  return {
    id,
    name: parsed.frontmatter.name || id,
    description: parsed.frontmatter.description || '',
    license: parsed.frontmatter.license ? String(parsed.frontmatter.license) : undefined,
    agent,
    path: resolved,
    isSymlink: stat.isSymbolicLink(),
    linkedTo: stat.isSymbolicLink() ? globalStoreLink(resolved) : undefined,
    tags: parsed.tags,
    fileCount: files.length,
    referenceCount: references.length,
    missingReferences: references.filter(r => !r.exists).length,
    sizeBytes: size,
    updatedAt,
    installedIn: agentsWithSkill(id),
    conflictsIn: [],
    frontmatter: publicFrontmatter(parsed.frontmatter),
    content: parsed.content,
    files,
    references
  }
}

/** Lists all skills of an agent directory. Missing directories yield an empty list. */
export function listSkills(agent: AgentId): SkillSummary[] {
  const dir = agentDir(agent)
  if (!existsSync(dir)) return []

  const skills: SkillSummary[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    const detail = readSkillDetail(agent, entry.name)
    if (!detail) continue
    skills.push(toSummary(detail))
  }
  return skills.sort((a, b) => a.id.localeCompare(b.id))
}

export function toSummary(detail: SkillDetail): SkillSummary {
  const { frontmatter: _fm, content: _content, files: _files, references: _references, ...summary } = detail
  return summary
}

/** All skills across every location, including the global store. */
export function listAllSkills(): SkillSummary[] {
  const agents: AgentId[] = ['global', ...AGENTS.map(a => a.id as AgentId)]
  const byId = new Map<string, SkillSummary>()
  const result: SkillSummary[] = []

  for (const agent of agents) {
    for (const skill of listSkills(agent)) {
      const existing = byId.get(skill.id)
      if (!existing) {
        byId.set(skill.id, skill)
        result.push(skill)
      } else if (existing.agent !== 'global' && skill.agent === 'global') {
        // Prefer the canonical copy as the representative entry.
        result[result.indexOf(existing)] = skill
        byId.set(skill.id, skill)
      }
    }
  }

  // Fill conflicts: same id, different content in another location.
  for (const skill of result) {
    skill.conflictsIn = (['global', ...AGENTS.map(a => a.id as AgentId)] as AgentId[])
      .filter(a => a !== skill.agent && existsSync(skillPath(a, skill.id)))
      .filter(a => !sameContent(a, skill.agent, skill.id))
  }
  return result.sort((a, b) => a.id.localeCompare(b.id))
}

function sameContent(a: AgentId, b: AgentId, id: string): boolean {
  const pa = skillPath(a, id)
  const pb = skillPath(b, id)
  try {
    return realpathSync(pa) === realpathSync(pb)
      || readFileSync(join(realpathSync(pa), 'SKILL.md'), 'utf8') === readFileSync(join(realpathSync(pb), 'SKILL.md'), 'utf8')
  } catch {
    return false
  }
}

/** Agent ids (including `global`) whose directory currently contains this skill. */
export function agentsWithSkill(id: string): AgentId[] {
  const found: AgentId[] = []
  for (const agent of ['global', ...AGENTS.map(a => a.id as AgentId)] as AgentId[]) {
    if (existsSync(skillPath(agent, id))) found.push(agent)
  }
  return found
}

/** Returns the skill id inside the global store when `resolved` points there. */
export function globalStoreLink(resolved: string): string | undefined {
  let store: string
  try {
    store = realpathSync(agentDir('global'))
  } catch {
    return undefined
  }
  const rel = relative(store, resolved)
  if (!rel || rel.startsWith('..') || rel.includes('/')) return undefined
  return rel
}

export function listFiles(dir: string, prefix = ''): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...listFiles(join(dir, entry.name), rel))
    else out.push(rel)
  }
  return out.sort()
}

export function measure(dir: string): { size: number, updatedAt: string } {
  let size = 0
  let mtime = 0
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (IGNORED.has(entry.name)) continue
      const full = join(current, entry.name)
      const st = lstatSync(full)
      if (entry.isDirectory()) walk(full)
      else {
        size += st.size
        mtime = Math.max(mtime, st.mtimeMs)
      }
    }
  }
  walk(dir)
  return { size, updatedAt: new Date(mtime || Date.now()).toISOString() }
}
