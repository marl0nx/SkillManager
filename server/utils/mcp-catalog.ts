import { spawnSync } from 'node:child_process'
import type { McpInput } from '#shared/types'

/**
 * MCP catalog backed by agenticskills.io.
 *
 * The directory has no public API, but its client bundle embeds the full
 * server list (181 entries) as a JS object literal in a Next.js chunk. We
 * fetch the chunk referenced by the /mcp page, locate the array and convert
 * it to JSON. A server page still provides the per-server setup configs.
 * Read-only: the catalog never installs or runs anything.
 */

const UA = { 'user-agent': 'skillmgr (+https://github.com/marl0nx/SkillManager)' }
const TIMEOUT = 20_000
const PAGE = 'https://agenticskills.io/mcp'
/** Start of the MCP array inside the chunk, and the marker that ends it. */
const ARRAY_START = 's=[{slug:"notion"'

export interface McpCatalogEntry {
  slug: string
  name: string
  author?: string
  description: string
  category?: string
  official: boolean
  verified: boolean
  transport: string[]
  language?: string
  requiresApiKey: boolean
  /** Directory trust level: official | verified | community. */
  trustLevel?: string
  stars?: number
  githubUrl?: string
  tags: string[]
  url: string
}

export interface McpConfigBlock {
  label: string
  file?: string
  code: string
}

export interface McpCatalogDetail extends McpCatalogEntry {
  suggested?: Omit<McpInput, 'targets'>
  snippet?: string
  configs?: McpConfigBlock[]
  /** Where the setup snippet came from (directory "configSource"). */
  configSource?: string
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(TIMEOUT) })
  if (res.ok) return res.text()

  // Bun's fetch is sometimes blocked by the directory's bot protection while
  // curl gets through; fall back to curl (with an explicit timeout and size cap).
  const viaCurl = spawnSync('curl', ['-sS', '-L', '--max-time', '20', '--max-filesize', '2000000', '-A', UA['user-agent'], url], { encoding: 'utf8' })
  if (viaCurl.status === 0 && viaCurl.stdout) return viaCurl.stdout
  throw new Error(`${url} responded with ${res.status}`)
}

/* ------------------------------------------------------------------ */
/* JS object literal → JSON (the chunk is not valid JSON)              */
/* ------------------------------------------------------------------ */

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

/** Finds the balanced end of the array that starts at `start` (a `[`). */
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

/** Extracts the raw server array from the client chunk. */
export function extractCatalogArray(chunk: string): unknown[] {
  const start = chunk.indexOf(ARRAY_START)
  if (start === -1) throw new Error('Catalog array not found in directory bundle')
  const arrayStart = chunk.indexOf('[', start)
  const end = findArrayEnd(chunk, arrayStart)
  if (end === -1) throw new Error('Catalog array is not closed')
  const literal = chunk.slice(arrayStart, end + 1)
  return JSON.parse(jsLiteralToJson(literal)) as unknown[]
}

/* ------------------------------------------------------------------ */
/* Bundle discovery + cache                                            */
/* ------------------------------------------------------------------ */

interface RawServer {
  slug: string
  name: string
  description?: string
  author?: { name?: string }
  category?: string
  isOfficial?: boolean
  trustLevel?: string
  githubStars?: number
  githubUrl?: string
  transport?: string[]
  requiresApiKey?: boolean
  language?: string
  tags?: string[]
  configSource?: string
  config?: McpConfigBlock[]
}

interface Cache {
  chunkUrl: string
  servers: RawServer[]
  fetchedAt: number
}
let cache: Cache | null = null
const CACHE_MS = 10 * 60 * 1000

async function loadServers(): Promise<RawServer[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache.servers

  const page = await getText(PAGE)
  const chunks = [...new Set([...page.matchAll(/\/_next\/static\/immutable\/chunks\/[a-z0-9_-]+\.js/gi)].map(m => m[0]))]
  let chunkUrl = cache?.chunkUrl
  let servers: RawServer[] | null = null

  // Try the previously known chunk first, then the chunks referenced by the page.
  const candidates = [...(chunkUrl ? [chunkUrl] : []), ...chunks.map(c => `https://agenticskills.io${c}`)]
  for (const url of candidates) {
    try {
      const text = await getText(url)
      if (!text.includes(ARRAY_START)) continue
      servers = extractCatalogArray(text) as RawServer[]
      chunkUrl = url
      break
    } catch {
      // try next candidate
    }
  }
  if (!servers) throw new Error('Could not find the catalog data in the directory bundle')

  cache = { chunkUrl: chunkUrl!, servers, fetchedAt: Date.now() }
  return servers
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

function toEntry(raw: RawServer): McpCatalogEntry {
  return {
    slug: raw.slug,
    name: raw.name,
    author: raw.author?.name,
    description: raw.description ?? '',
    category: raw.category,
    official: !!raw.isOfficial,
    verified: raw.trustLevel === 'verified',
    transport: raw.transport ?? [],
    language: raw.language,
    requiresApiKey: !!raw.requiresApiKey,
    trustLevel: raw.trustLevel,
    stars: raw.githubStars,
    githubUrl: raw.githubUrl,
    tags: raw.tags ?? [],
    url: `https://agenticskills.io/mcp/${raw.slug}`
  }
}

/** Searches the full directory. Empty query returns everything (sorted by stars). */
export async function searchMcpCatalog(query: string): Promise<McpCatalogEntry[]> {
  const servers = await loadServers()
  const needle = query.trim().toLowerCase()
  return servers
    .filter((raw) => {
      if (!needle) return true
      const haystack = [raw.slug, raw.name, raw.description, raw.author?.name, raw.category, raw.language, ...(raw.tags ?? [])].join(' ').toLowerCase()
      return needle.split(/\s+/).every(part => haystack.includes(part))
    })
    .map(toEntry)
    .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || a.name.localeCompare(b.name))
}

/** Directory detail including the setup configs from the embedded payload. */
export async function getMcpCatalogDetail(slug: string): Promise<McpCatalogDetail> {
  if (!/^[a-z0-9-]+$/i.test(slug)) throw createError({ statusCode: 400, statusMessage: 'Invalid slug' })
  const servers = await loadServers()
  const raw = servers.find(s => s.slug === slug)
  if (!raw) throw createError({ statusCode: 404, statusMessage: 'Server not found in catalog' })

  const configs = raw.config ?? []
  return {
    ...toEntry(raw),
    snippet: configs[0]?.code,
    suggested: parseConfigs(slug, configs),
    configs,
    configSource: raw.configSource
  }
}

/* ------------------------------------------------------------------ */
/* Setup snippet → server config                                       */
/* ------------------------------------------------------------------ */

/** Turns a CLI setup command into a config entry when possible (`claude mcp add …`). */
function parseCliSnippet(slug: string, code: string): Omit<McpInput, 'targets'> | undefined {
  const tokens = code.match(/"[^"]*"|\S+/g)?.map(t => t.replace(/^"|"$/g, '')) ?? []
  const addAt = tokens.indexOf('add')
  if (addAt === -1) return undefined

  // Flags may come before the server name; skip them to find it.
  let nameAt = addAt + 1
  while (nameAt < tokens.length && tokens[nameAt]!.startsWith('-')) nameAt += 2
  if (!tokens[nameAt]) return undefined

  let transport: 'stdio' | 'http' | 'sse' = 'stdio'
  let url: string | undefined
  const headers: Record<string, string> = {}
  for (let i = addAt + 1; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t === '--transport' && tokens[i + 1]) {
      transport = tokens[i + 1] as 'http' | 'sse'
      i++
    } else if (t === '--header' && tokens[i + 1]) {
      const [key, ...rest] = tokens[i + 1]!.split(':')
      if (key) headers[key.trim()] = rest.join(':').trim()
      i++
    } else if (t === '--') {
      const rest = tokens.slice(i + 1)
      if (!rest.length) return undefined
      return { name: slug, transport: 'stdio', command: rest[0], args: rest.slice(1) }
    } else if (/^https?:\/\//.test(t)) {
      url = t
    }
  }
  if (url) return { name: slug, transport, url, headers: Object.keys(headers).length ? headers : undefined }
  return undefined
}

/** Builds a server entry from the listed config blocks (JSON or `claude mcp add`). */
export function parseConfigs(slug: string, blocks: McpConfigBlock[]): Omit<McpInput, 'targets'> | undefined {
  // Prefer local (npx/uvx) blocks over remote ones: easier to verify and run.
  const ordered = [...blocks].sort((a, b) => Number(b.label.toLowerCase().includes('local')) - Number(a.label.toLowerCase().includes('local')))
  for (const block of ordered) {
    const text = block.code.trim()
    const wrapped = text.startsWith('"mcpServers"') ? `{ ${text} }` : text
    try {
      const json = JSON.parse(wrapped) as Record<string, unknown>
      const servers = (json.mcpServers ?? json.servers ?? json) as Record<string, unknown>
      const isMcpFile = /mcp|claude/i.test(block.file ?? '') || json.mcpServers !== undefined
      if (!isMcpFile && !(slug in servers)) continue
      const entry = (servers[slug] ?? Object.values(servers)[0]) as Record<string, unknown> | undefined
      if (!entry || typeof entry !== 'object') continue
      const url = (entry.url ?? entry.serverUrl ?? entry.httpUrl) as string | undefined
      const command = typeof entry.command === 'string' ? entry.command : undefined
      const args = Array.isArray(entry.args) ? entry.args.map(String) : undefined
      const headers = entry.headers as Record<string, string> | undefined
      const env = entry.env as Record<string, string> | undefined
      if (url) return { name: slug, transport: 'http', url, headers }
      if (command) return { name: slug, transport: 'stdio', command, args, env }
    } catch {
      const cli = parseCliSnippet(slug, text)
      if (cli) return cli
    }
  }
  return undefined
}

/** Test hook: drop the in-memory catalog cache. */
export function resetCatalogCache(): void {
  cache = null
}
