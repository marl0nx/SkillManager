import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentId, AgentInfo } from '#shared/types'

/**
 * The canonical store. Global skills live here once and are symlinked into
 * each agent directory that has them enabled.
 */
export const GLOBAL_DIR = '.agents/skills'

interface AgentDefinition {
  id: Exclude<AgentId, 'global'>
  name: string
  dir: string
}

/** Ordered list of supported agents. Add a new agent by adding an entry here. */
export const AGENTS: AgentDefinition[] = [
  { id: 'claude', name: 'Claude Code', dir: '.claude/skills' },
  { id: 'opencode', name: 'OpenCode', dir: '.config/opencode/skills' },
  { id: 'codex', name: 'Codex', dir: '.codex/skills' },
  { id: 'cursor', name: 'Cursor', dir: '.cursor/skills' },
  { id: 'windsurf', name: 'Windsurf', dir: '.windsurf/skills' },
  { id: 'cline', name: 'Cline', dir: '.cline/skills' },
  { id: 'gemini', name: 'Gemini CLI', dir: '.gemini/skills' },
  { id: 'copilot', name: 'GitHub Copilot', dir: '.copilot/skills' }
]

const AGENT_IDS = new Set<AgentId>(['global', ...AGENTS.map(a => a.id)])

export function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && AGENT_IDS.has(value as AgentId)
}

export function assertAgentId(value: unknown): AgentId {
  if (!isAgentId(value)) {
    throw createError({ statusCode: 400, statusMessage: `Unknown agent: ${String(value)}` })
  }
  return value
}

export function assertAgentIds(value: unknown): AgentId[] {
  if (!Array.isArray(value)) {
    throw createError({ statusCode: 400, statusMessage: 'targets must be an array' })
  }
  return [...new Set(value.map(assertAgentId))]
}

/** Absolute directory for an agent. */
export function agentDir(id: AgentId): string {
  if (id === 'global') return join(homedir(), GLOBAL_DIR)
  const def = AGENTS.find(a => a.id === id)
  if (!def) throw new Error(`Unknown agent: ${id}`)
  return join(homedir(), def.dir)
}

export function agentName(id: AgentId): string {
  if (id === 'global') return 'Global'
  return AGENTS.find(a => a.id === id)?.name ?? id
}

export function listAgents(): AgentInfo[] {
  return [
    { id: 'global', name: 'Global', dir: GLOBAL_DIR, installed: true, canonical: true },
    ...AGENTS.map(a => ({
      id: a.id as AgentId,
      name: a.name,
      dir: a.dir,
      installed: existsSync(join(homedir(), a.dir))
    }))
  ]
}

/**
 * Guards against path traversal: a skill id must be a single, safe path segment.
 */
export function assertSkillId(id: unknown): string {
  if (
    typeof id !== 'string'
    || id.length === 0
    || id.length > 64
    || !/^[a-z0-9][a-z0-9._-]*$/i.test(id)
    || id.includes('..')
    || id.endsWith('.')
  ) {
    throw createError({ statusCode: 400, statusMessage: `Invalid skill id: ${String(id)}` })
  }
  return id
}

export function skillPath(agent: AgentId, id: string): string {
  return join(agentDir(agent), assertSkillId(id))
}

/** Normalises a human title into a skill id. */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'skill'
}
