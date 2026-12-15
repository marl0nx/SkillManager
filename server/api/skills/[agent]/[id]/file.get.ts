import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { assertAgentId } from '../../../../utils/agents'
import { normalizeReference } from '../../../../utils/skill-references'
import { readSkillDetail } from '../../../../utils/skill-store'

const TEXT_EXT = /\.(md|markdown|txt|json|ya?ml|toml|js|ts|mjs|cjs|py|sh|css|html|xml|csv|svg)$/i

/** GET /api/skills/:agent/:id/file?path=references/guide.md */
export default defineEventHandler((event) => {
  const agent = assertAgentId(getRouterParam(event, 'agent'))
  const id = getRouterParam(event, 'id')!
  const rawPath = String(getQuery(event).path ?? '')
  const path = normalizeReference(rawPath)
  if (!path) throw createError({ statusCode: 400, statusMessage: 'Invalid file path' })

  const detail = readSkillDetail(agent, id)
  if (!detail) throw createError({ statusCode: 404, statusMessage: 'Skill not found' })

  const full = join(detail.path, path)
  if (!existsSync(full)) throw createError({ statusCode: 404, statusMessage: `File not found: ${path}` })

  // Follow symlinks and make sure the target still lives inside the skill folder.
  const root = realpathSync(detail.path)
  const real = realpathSync(full)
  const rel = relative(root, real)
  if (!rel || rel.startsWith('..') || rel.includes('..')) {
    throw createError({ statusCode: 400, statusMessage: 'File is outside the skill folder' })
  }

  const stat = statSync(full)
  if (!stat.isFile()) throw createError({ statusCode: 400, statusMessage: 'Not a file' })

  const binary = !TEXT_EXT.test(path) || stat.size > 512_000
  return {
    path,
    sizeBytes: stat.size,
    binary,
    content: binary ? null : readFileSync(full, 'utf8')
  }
})
