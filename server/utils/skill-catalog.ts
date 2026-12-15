import { spawnSync } from 'node:child_process'
import type { SourceSkill } from '#shared/types'

/**
 * Full agenticskills.io skills catalog. Like the MCP directory, the site has
 * no public API but embeds its skill list as a JS object literal inside a
 * Next.js chunk. We fetch the chunk referenced by /skills, locate the array
 * and convert it to JSON. Results are cached in memory.
 */

const UA = { 'user-agent': 'skillmgr (+https://github.com/marl0nx/SkillManager)' }
const TIMEOUT = 20_000
const PAGE = 'https://agenticskills.io/skills'
const ARRAY_START = 'o=[{slug:"alibaba-cloud-developer-docs"'
const CACHE_MS = 10 * 60 * 1000

export interface SkillCatalogEntry extends SourceSkill {
  slug: string
  quality?: string
  license?: string
  platforms?: string[]
  installCommand?: string
  lastUpdated?: string
}

interface RawSkill {
  slug: string
  name: string
  description?: string
  author?: { name?: string, username?: string }
  category?: string
  tags?: string[]
  platforms?: string[]
  githubUrl?: string
  installCommand?: string
  quality?: string
  license?: string
  lastUpdated?: string
  isOfficial?: boolean
  isFeatured?: boolean
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(TIMEOUT) })
  if (res.ok) return res.text()
  // Bun's fetch is sometimes blocked by the directory's bot protection while
  // curl gets through; fall back to curl (explicit timeout and size cap).
  const viaCurl = spawnSync('curl', ['-sS', '-L', '--max-time', '20', '--max-filesize', '2000000', '-A', UA['user-agent'], url], { encoding: 'utf8' })
  if (viaCurl.status === 0 && viaCurl.stdout) return viaCurl.stdout
  throw new Error(`${url} responded with ${res.status}`)
}

/** JS object literal → JSON (same converter as the MCP catalog). */
function jsLiteralToJson(src: string): string {
  let out = ''
  let i = 0
  const n = src.length
  while (i < n) {
    const c = src[i]!
    if (c === '"' || c === '\'' || c === '`') {
      let j = i + 1
      let value = ''
      while (j < n) {
        const d = src[j]!
        if (d === '\\') {
          const e = src[j + 1]
          if (e === 'n') value += '\n'
          else if (e === 't') value += '\t'
          else if (e === 'r') value += '\r'
          else if (e === 'u') {
            value += String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16))
            j += 4
          } else if (e === 'x') {
            value += String.fromCharCode(parseInt(src.slice(j + 2, j + 4), 16))
            j += 2
          } else if (e !== undefined) value += e
          j += 2
          continue
        }
        if (d === c) break
        value += d
        j++
      }
      out += JSON.stringify(value)
      i = j + 1
      continue
    }
    if (c === '!' && src[i + 1] === '0') {
      out += 'true'
      i += 2
      continue
    }
    if (c === '!' && src[i + 1] === '1') {
      out += 'false'
      i += 2
      continue
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < n && /[\w$]/.test(src[j]!)) j++
      const word = src.slice(i, j)
      let k = j
      while (src[k] === ' ') k++
      out += src[k] === ':' ? JSON.stringify(word) : word
      i = j
      continue
    }
    out += c
    i++
  }
  return out
}

function findArrayEnd(src: string, start: number): number {
  let depth = 0
  let inString: string | null = null
  for (let k = start; k < src.length; k++) {
    const c = src[k]!
    if (inString) {
      if (c === '\\') {
        k++
        continue
      }
      if (c === inString) inString = null
      continue
    }
    if (c === '"' || c === '\'' || c === '`') {
      inString = c
      continue
    }
    if (c === '[') depth++
    else if (c === ']') {
      depth--
      if (depth === 0) return k
    }
  }
  return -1
}

/** Extracts the raw skill array from the client chunk. */
export function extractSkillsArray(chunk: string): unknown[] {
  const start = chunk.indexOf(ARRAY_START)
  if (start === -1) throw new Error('Skill catalog array not found in directory bundle')
  const arrayStart = chunk.indexOf('[', start)
  const end = findArrayEnd(chunk, arrayStart)
  if (end === -1) throw new Error('Skill catalog array is not closed')
  return JSON.parse(jsLiteralToJson(chunk.slice(arrayStart, end + 1))) as unknown[]
}

interface Cache {
  chunkUrl: string
  skills: RawSkill[]
  fetchedAt: number
}
let cache: Cache | null = null

async function loadSkills(): Promise<RawSkill[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache.skills
  const page = await getText(PAGE)
  const chunks = [...new Set([...page.matchAll(/\/_next\/static\/immutable\/chunks\/[a-z0-9_-]+\.js/gi)].map(m => m[0]))]
  const candidates = [...(cache?.chunkUrl ? [cache.chunkUrl] : []), ...chunks.map(c => `https://agenticskills.io${c}`)]
  let skills: RawSkill[] | null = null
  let chunkUrl = cache?.chunkUrl ?? ''
  for (const url of candidates) {
    try {
      const text = await getText(url)
      if (!text.includes(ARRAY_START)) continue
      skills = extractSkillsArray(text) as RawSkill[]
      chunkUrl = url
      break
    } catch {
      // try next candidate
    }
  }
  if (!skills) throw new Error('Could not find the skill catalog in the directory bundle')
  cache = { chunkUrl, skills, fetchedAt: Date.now() }
  return skills
}

function toEntry(raw: RawSkill): SkillCatalogEntry {
  const slug = raw.slug
  return {
    slug,
    ref: `agenticskills:${slug}`,
    name: raw.name,
    description: raw.description ?? '',
    author: raw.author?.name,
    repo: raw.githubUrl?.match(/github\.com\/([^/]+\/[^/]+)/)?.[1],
    url: `https://agenticskills.io/skills/${slug}`,
    category: raw.category,
    source: 'agenticskills',
    quality: raw.quality,
    license: raw.license,
    platforms: raw.platforms,
    installCommand: raw.installCommand,
    lastUpdated: raw.lastUpdated
  }
}

/** Searches the full skills directory (all entries, sorted by quality then name). */
export async function searchSkillCatalog(query: string): Promise<SkillCatalogEntry[]> {
  const skills = await loadSkills()
  const needle = query.trim().toLowerCase()
  return skills
    .filter((raw) => {
      if (!needle) return true
      const haystack = [raw.slug, raw.name, raw.description, raw.author?.name, raw.category, raw.license, ...(raw.tags ?? []), ...(raw.platforms ?? [])].join(' ').toLowerCase()
      return needle.split(/\s+/).every(part => haystack.includes(part))
    })
    .map(toEntry)
    .sort((a, b) => (a.quality ?? 'Z').localeCompare(b.quality ?? 'Z') || a.name.localeCompare(b.name))
}

/** Test hook: drop the in-memory catalog cache. */
export function resetSkillCatalogCache(): void {
  cache = null
}
