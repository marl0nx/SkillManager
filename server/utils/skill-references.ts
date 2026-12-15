import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { SkillReference } from '#shared/types'

/**
 * Finds files referenced from SKILL.md (e.g. `references/guide.md`, `scripts/run.sh`).
 * Only relative paths that point inside the skill folder are considered.
 */

const EXTENSIONS = 'md|markdown|txt|json|ya?ml|toml|js|ts|mjs|cjs|py|sh|css|html|xml|csv|svg|png|jpe?g|gif|webp|pdf'

/**
 * Matches paths like `references/guide.md` inside inline code, markdown links,
 * or plain text. Requires at least one slash so bare words like `SKILL.md`
 * stay out of the list.
 */
const REFERENCE_RE = new RegExp(
  `(?<![A-Za-z0-9_./-])(?:\\./)?([A-Za-z0-9_][A-Za-z0-9_.-]*(?:/[A-Za-z0-9_.-]+)+\\.(?:${EXTENSIONS}))(?![A-Za-z0-9_.-])`,
  'g'
)

/** Extracts relative paths mentioned in the markdown body, in order of appearance. */
export function extractReferences(content: string): string[] {
  const found: string[] = []
  for (const match of content.matchAll(REFERENCE_RE)) {
    const path = normalizeReference(match[1]!)
    if (path && !found.includes(path)) found.push(path)
  }
  return found
}

/** Rejects absolute paths and traversal; returns a clean relative path or null. */
export function normalizeReference(raw: string): string | null {
  const unified = raw.replace(/\\/g, '/')
  // Absolute paths and traversal never point inside a skill folder.
  if (unified.startsWith('/')) return null
  const path = unified.replace(/^\.\//, '')
  if (!path) return null
  if (path.split('/').some(part => part === '..' || part === '')) return null
  return path
}

/**
 * Resolves the references of a skill against its folder. References with at
 * least one slash (folders like `references/`) are included even when missing,
 * so the UI can show a broken link.
 */
export function resolveReferences(content: string, skillDir: string): SkillReference[] {
  const paths = extractReferences(content).filter(path => path.includes('/'))
  return paths.map((path) => {
    const full = join(skillDir, path)
    const exists = existsSync(full)
    let sizeBytes = 0
    if (exists) {
      try {
        sizeBytes = statSync(full).size
      } catch {
        // ignore unreadable files
      }
    }
    return { path, exists, sizeBytes }
  })
}
