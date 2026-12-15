import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve } from 'node:path'
import type { AgentId, InstallInput, InstallMode } from '#shared/types'
import { agentDir, assertAgentId, assertSkillId, slugify } from './agents'
import { placeSkill } from './skill-ops'
import { resolveAgenticSkill } from './sources'

/**
 * Installs skills from outside: git repositories, `owner/repo@skill` references
 * and agenticskills slugs. Repositories are cloned into a temp directory,
 * SKILL.md folders are located and copied (or symlinked) into the targets.
 */

interface CloneResult {
  dir: string
  cleanup: () => void
}

export function cloneRepo(url: string): CloneResult {
  // Only http(s) remotes: no ext::, ssh, git:// or file:// transports.
  if (!/^https?:\/\/[^\s]+$/i.test(url)) {
    throw createError({ statusCode: 400, statusMessage: 'Only https:// repository URLs are supported' })
  }
  const dir = mkdtempSync(join(tmpdir(), 'skillmgr-'))
  const result = spawnSync('git', ['clone', '--depth', '1', '--single-branch', '--', url, dir], {
    encoding: 'utf8',
    env: { ...process.env, GIT_ALLOW_PROTOCOL: 'https:http', GIT_TERMINAL_PROMPT: '0' }
  })
  if (result.status !== 0) {
    rmSync(dir, { recursive: true, force: true })
    throw createError({ statusCode: 400, statusMessage: `git clone failed: ${result.stderr.trim().split('\n').pop()}` })
  }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

/** Finds every directory containing a SKILL.md below `root`. */
export function findSkillDirs(root: string, depth = 0): string[] {
  const found: string[] = []
  if (existsSync(join(root, 'SKILL.md'))) return [root]
  if (depth > 4) return found
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue
    found.push(...findSkillDirs(join(root, entry.name), depth + 1))
  }
  return found
}

/**
 * Accepts:
 * - `https://github.com/owner/repo(.git)`
 * - `owner/repo`
 * - `owner/repo@skill-name`
 * - `agenticskills:slug`
 * - any local path
 */
export async function installSkill(input: InstallInput): Promise<{ installed: string[], agents: AgentId[] }> {
  const targets = [...new Set(input.targets)].map(assertAgentId)
  if (!targets.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one target' })
  const mode: InstallMode = input.mode ?? (targets.includes('global') ? 'symlink' : 'copy')

  let ref = input.ref.trim()
  let subdir = input.subdir

  if (ref.startsWith('agenticskills:')) {
    const resolved = await resolveAgenticSkill(ref.slice('agenticskills:'.length))
    ref = resolved.ref
    subdir = subdir ?? resolved.subdir
  }

  // `owner/repo@skill`
  let skillName: string | undefined
  if (/^[a-z0-9_.-]+\/[a-z0-9_.-]+@[a-z0-9_.-]+$/i.test(ref)) {
    ;[ref, skillName] = ref.split('@') as [string, string]
  }

  let clone: CloneResult | null = null
  let sourceRoot: string
  if (ref.startsWith('/') || ref.startsWith('.') || ref.startsWith('~')) {
    // Local folders are only accepted as explicit paths, never as URLs.
    sourceRoot = resolve(ref)
  } else {
    const url = /^https?:\/\//.test(ref) ? ref : `https://github.com/${ref}.git`
    clone = cloneRepo(url)
    sourceRoot = clone.dir
  }

  try {
    const dirs = findSkillDirs(sourceRoot)
    let selected: string[]
    if (subdir) {
      const match = dirs.find((d) => {
        const rel = relative(sourceRoot, d).split('\\').join('/')
        return rel === subdir || rel.endsWith(`/${subdir}`) || basename(d) === subdir
      })
      selected = match ? [match] : []
    } else if (skillName) {
      selected = dirs.filter(d => basename(d) === skillName || d.endsWith(`/${skillName}`))
    } else {
      selected = dirs.filter(d => d !== sourceRoot)
      if (!selected.length && dirs.length) selected = dirs
    }

    if (!selected.length) {
      throw createError({ statusCode: 404, statusMessage: `No SKILL.md found for ${input.ref}` })
    }

    const installed: string[] = []
    for (const dir of selected) {
      const id = detectSkillId(dir)
      const overwrite = input.overwrite ?? false
      const globalPath = join(agentDir('global'), id)

      if (targets.includes('global')) {
        if (!overwrite && existsSync(globalPath)) {
          throw createError({ statusCode: 409, statusMessage: `${id} is already installed globally` })
        }
        mkdirSync(globalPath, { recursive: true })
        copySkillDir(dir, globalPath)
        for (const agent of targets) {
          if (agent !== 'global') placeSkill(globalPath, agent, id, 'symlink', true)
        }
      } else {
        const [primary, ...rest] = targets as [AgentId, ...AgentId[]]
        const primaryPath = join(agentDir(primary), id)
        if (existsSync(primaryPath) && !overwrite) {
          throw createError({ statusCode: 409, statusMessage: `${id} already exists in ${primary}` })
        }
        mkdirSync(primaryPath, { recursive: true })
        copySkillDir(dir, primaryPath)
        for (const agent of rest) placeSkill(primaryPath, agent, id, mode === 'symlink' ? 'symlink' : 'copy', overwrite)
      }
      installed.push(id)
    }
    return { installed, agents: targets }
  } finally {
    clone?.cleanup()
  }
}

/** Uses the frontmatter name when it is a valid id, otherwise the directory name. */
function detectSkillId(dir: string): string {
  const raw = readFileSync(join(dir, 'SKILL.md'), 'utf8')
  const name = raw.match(/^name:\s*["']?([^"'\n]+)["']?/m)?.[1]?.trim()
  return assertSkillId(slugify(name || basename(dir)))
}

/** Copies a skill folder and makes sure its SKILL.md declares a name. */
function copySkillDir(dir: string, dest: string): void {
  cpSync(dir, dest, { recursive: true, filter: src => !src.includes('/.git') && !src.endsWith('/.git') })
  const file = join(dest, 'SKILL.md')
  let raw = readFileSync(file, 'utf8')
  if (!/^name:/m.test(raw)) {
    raw = raw.startsWith('---') ? raw.replace(/^---\r?\n/, `---\nname: ${basename(dest)}\n`) : `---\nname: ${basename(dest)}\n---\n\n${raw}`
    writeFileSync(file, raw, 'utf8')
  }
}
