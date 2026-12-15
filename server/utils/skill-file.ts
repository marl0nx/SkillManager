import { parse, stringify } from 'yaml'
import type { SkillFrontmatter } from '#shared/types'

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export interface ParsedSkillFile {
  frontmatter: SkillFrontmatter
  content: string
  tags: string[]
}

/**
 * Parses a SKILL.md file: YAML frontmatter plus markdown body.
 * Tags are stored in the frontmatter under `x-skillmgr-tags` so the file stays
 * portable and the filesystem remains the single source of truth.
 */
export function parseSkillFile(raw: string): ParsedSkillFile {
  const text = raw.replace(/^\uFEFF/, '')
  const match = text.match(FRONTMATTER)
  let frontmatter: SkillFrontmatter = {}
  let content = text

  if (match) {
    try {
      const parsed = parse(match[1]!)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        frontmatter = parsed as SkillFrontmatter
      }
    } catch {
      // A broken frontmatter should not hide the skill; treat the whole file as body.
    }
    content = text.slice(match[0].length)
  }

  const tags = Array.isArray(frontmatter['x-skillmgr-tags'])
    ? (frontmatter['x-skillmgr-tags'] as unknown[]).map(String).filter(Boolean)
    : []

  return { frontmatter, content: content.replace(/^\r?\n+/, ''), tags }
}

/** Serialises frontmatter + body back into a SKILL.md file. */
export function serializeSkillFile(input: {
  frontmatter: Record<string, unknown>
  content: string
  tags?: string[]
}): string {
  const fm: Record<string, unknown> = { ...input.frontmatter }
  // Keep a stable, readable key order: name and description first.
  const ordered: Record<string, unknown> = {}
  if (fm.name !== undefined) ordered.name = fm.name
  if (fm.description !== undefined) ordered.description = fm.description
  for (const [key, value] of Object.entries(fm)) {
    if (key === 'name' || key === 'description' || value === undefined || value === null) continue
    ordered[key] = value
  }
  const tags = (input.tags ?? []).map(t => t.trim()).filter(Boolean)
  if (tags.length) ordered['x-skillmgr-tags'] = tags
  else delete ordered['x-skillmgr-tags']

  const yaml = stringify(ordered, { lineWidth: 0 }).trimEnd()
  return `---\n${yaml}\n---\n\n${input.content.trim()}\n`
}

/** Keeps only user-facing frontmatter fields, dropping the internal tags key. */
export function publicFrontmatter(frontmatter: SkillFrontmatter): SkillFrontmatter {
  const { ['x-skillmgr-tags']: _tags, ...rest } = frontmatter
  return rest
}
