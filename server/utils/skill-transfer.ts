import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import type { AgentId, ExportBundle } from '#shared/types'
import { AGENTS, agentDir, assertAgentId, assertSkillId } from './agents'
import { placeSkill } from './skill-ops'
import { listSkills, readSkillDetail } from './skill-store'
import { normalizeReference } from './skill-references'
import { serializeSkillFile } from './skill-file'

/** Every agent directory, global store first. */
const ALL_AGENTS: AgentId[] = ['global', ...AGENTS.map(a => a.id as AgentId)]

/** Limits that keep an uploaded archive from exhausting memory or disk. */
const MAX_ZIP_BYTES = 50 * 1024 * 1024
const MAX_UNZIPPED_BYTES = 100 * 1024 * 1024
const MAX_ENTRIES = 5000

/** Picks the most useful copy of a skill: global first, then the first agent that has it. */
function preferAgent(id: string): AgentId {
  return ALL_AGENTS.find(agent => existsSync(join(agentDir(agent), id))) ?? 'global'
}

/** Builds a portable bundle of the selected skills, or all global skills when omitted. */
export function buildExportBundle(ids?: string[]): ExportBundle {
  const selected = ids?.length
    ? ids.map(assertSkillId).map(id => readSkillDetail(preferAgent(id), id)).filter(Boolean)
    : listSkills('global').map(skill => readSkillDetail('global', skill.id)).filter(Boolean)

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    skills: selected.map(skill => ({
      id: skill!.id,
      name: skill!.name,
      description: skill!.description,
      frontmatter: skill!.frontmatter,
      content: skill!.content,
      files: collectTextFiles(skill!.path, skill!.files),
      tags: skill!.tags
    }))
  }
}

const TEXT_EXT = /\.(md|txt|json|ya?ml|toml|js|ts|mjs|cjs|py|sh|css|html|xml|csv|svg)$/i

function collectTextFiles(dir: string, files: string[]): Record<string, string> | undefined {
  const out: Record<string, string> = {}
  for (const file of files) {
    if (file === 'SKILL.md' || !TEXT_EXT.test(file)) continue
    const raw = readFileSync(join(dir, file), 'utf8')
    if (raw.length < 200_000) out[file] = raw
  }
  return Object.keys(out).length ? out : undefined
}

/** Zips a bundle: one folder per skill plus a `skillmgr-export.json` manifest. */
export function exportAsZip(ids?: string[]): Uint8Array {
  const bundle = buildExportBundle(ids)
  const tree: Record<string, Uint8Array> = {}
  // The manifest already carries the text files, so the zip only needs SKILL.md and binaries.
  for (const skill of bundle.skills) {
    const detail = readSkillDetail(preferAgent(skill.id), skill.id)!
    for (const file of detail.files) {
      if (file !== 'SKILL.md' && skill.files?.[file] !== undefined) continue
      tree[`${skill.id}/${file}`] = new Uint8Array(readFileSync(join(detail.path, file)))
    }
  }
  tree['skillmgr-export.json'] = new TextEncoder().encode(JSON.stringify(bundle, null, 2))
  return zipSync(tree, { level: 6 })
}

/** Imports a JSON bundle into the given targets. */
export function importBundle(bundle: ExportBundle, targets: AgentId[], overwrite = false): string[] {
  if (!bundle || bundle.version !== 1 || !Array.isArray(bundle.skills)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported bundle format' })
  }
  const agents = [...new Set(targets)].map(assertAgentId)
  if (!agents.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one target' })

  const imported: string[] = []
  for (const skill of bundle.skills) {
    const id = assertSkillId(skill.id)
    const files: Record<string, Uint8Array> = {}
    for (const [file, content] of Object.entries(skill.files ?? {})) {
      files[file] = new TextEncoder().encode(content)
    }
    // JSON bundles do not carry SKILL.md as a file, so rebuild it from the
    // bundle fields and keep the frontmatter and tags intact.
    files['SKILL.md'] = new TextEncoder().encode(serializeSkillFile({
      frontmatter: { ...skill.frontmatter, name: skill.name, description: skill.description },
      content: skill.content,
      tags: skill.tags
    }))
    imported.push(importSkill(id, files, agents, overwrite))
  }
  return imported
}

/** Imports a zip archive in the same layout `exportAsZip` produces, or any folder-per-skill zip. */
export function importZip(bytes: Uint8Array, targets: AgentId[], overwrite = false): string[] {
  if (bytes.length > MAX_ZIP_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Archive is too large' })
  }
  // Validate entries before decompressing: symlink bits and declared sizes are
  // in the central directory, so a zip bomb never gets expanded.
  let count = 0
  let declaredBytes = 0
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes, {
      filter: (file) => {
        if (isSymlinkEntry(file)) {
          throw createError({ statusCode: 400, statusMessage: `Symlinks are not allowed in archives: ${file.name}` })
        }
        if (file.name.endsWith('/')) return false
        count++
        declaredBytes += file.originalSize
        if (count > MAX_ENTRIES) throw createError({ statusCode: 413, statusMessage: 'Archive contains too many files' })
        if (declaredBytes > MAX_UNZIPPED_BYTES) throw createError({ statusCode: 413, statusMessage: 'Archive expands to too much data' })
        return true
      }
    })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    throw createError({ statusCode: 400, statusMessage: 'Invalid zip archive' })
  }

  const manifest = entries['skillmgr-export.json']
  if (manifest) {
    const bundle = JSON.parse(new TextDecoder().decode(manifest)) as ExportBundle
    if (!bundle || bundle.version !== 1 || !Array.isArray(bundle.skills)) {
      throw createError({ statusCode: 400, statusMessage: 'Unsupported bundle format' })
    }
    const binary: Record<string, Record<string, Uint8Array>> = {}
    for (const [name, data] of Object.entries(entries)) {
      if (name === 'skillmgr-export.json') continue
      const [top, ...rest] = name.split('/')
      if (!top || !rest.length) continue
      const bucket = binary[top] ??= {}
      bucket[rest.join('/')] = data
    }
    const agents = [...new Set(targets)].map(assertAgentId)
    if (!agents.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one target' })
    const imported: string[] = []
    for (const skill of bundle.skills) {
      const id = assertSkillId(skill.id)
      const files: Record<string, Uint8Array> = {}
      for (const [file, content] of Object.entries(skill.files ?? {})) files[file] = new TextEncoder().encode(content)
      for (const [file, data] of Object.entries(binary[id] ?? {})) files[file] = data
      imported.push(importSkill(id, files, agents, overwrite))
    }
    return imported
  }

  const agents = [...new Set(targets)].map(assertAgentId)
  const dirs = new Map<string, Record<string, Uint8Array>>()
  for (const [name, data] of Object.entries(entries)) {
    if (name.startsWith('__MACOSX') || name.endsWith('.DS_Store')) continue
    const [top, ...rest] = name.split('/')
    if (!top || !rest.length) continue
    const bucket = dirs.get(top) ?? {}
    bucket[rest.join('/')] = data
    dirs.set(top, bucket)
  }
  const imported: string[] = []
  for (const [id, files] of dirs) {
    if (!files['SKILL.md']) continue
    imported.push(importSkill(assertSkillId(id), files, agents, overwrite))
  }
  if (!imported.length) {
    throw createError({ statusCode: 400, statusMessage: 'No SKILL.md found in archive' })
  }
  return imported
}

/** Unix symlink entries carry mode 0o120000 in the upper 16 bits of externalFileAttributes. */
function isSymlinkEntry(file: { attrs: number }): boolean {
  // fflate reports the top 16 bits as the Unix st_mode; S_IFLNK is 0xA000.
  return ((file.attrs >>> 16) & 0o170000) === 0o120000
}

/** Writes a skill from raw file contents into a staging dir, then places it into every target. */
function importSkill(id: string, files: Record<string, Uint8Array>, agents: AgentId[], overwrite: boolean): string {
  for (const agent of agents) {
    const target = join(agentDir(agent), id)
    if (existsSync(target) && !overwrite) {
      throw createError({ statusCode: 409, statusMessage: `${id} already exists in ${agent}` })
    }
  }
  const staging = mkdtempSync(join(tmpdir(), 'skillmgr-import-'))
  try {
    const dir = join(staging, id)
    mkdirSync(dir, { recursive: true })
    for (const [file, data] of Object.entries(files)) {
      const full = join(dir, assertSafeRelative(file))
      mkdirSync(join(full, '..'), { recursive: true })
      writeFileSync(full, data)
    }
    if (!existsSync(join(dir, 'SKILL.md'))) {
      throw createError({ statusCode: 400, statusMessage: `Skill ${id} has no SKILL.md` })
    }
    for (const agent of agents) {
      placeSkill(dir, agent, id, 'copy', overwrite)
    }
    return id
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function assertSafeRelative(file: string): string {
  const clean = normalizeReference(file)
  if (!clean) {
    throw createError({ statusCode: 400, statusMessage: `Unsafe path in bundle: ${file}` })
  }
  return clean
}
