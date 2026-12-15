import type { McpInput } from '#shared/types'

/**
 * MCP catalog backed by agenticskills.io. The directory has no public API, so
 * the server parses the /mcp index page (title, author, description, category,
 * transport/install hints) and a server page for the setup snippet.
 * Read-only: the catalog never installs or runs anything.
 */

const UA = { 'user-agent': 'skillmgr (+https://github.com/marl0nx/SkillManager)' }
const TIMEOUT = 15_000

export interface McpCatalogEntry {
  /** Directory slug, e.g. `context7`. */
  slug: string
  name: string
  author?: string
  description: string
  category?: string
  /** Official / Verified badges from the directory. */
  official: boolean
  verified: boolean
  /** Hints parsed from the card: stdio, http, oauth, api key, python… */
  tags: string[]
  /** Popularity hint shown on the directory. */
  popularity?: string
  /** Directory page. */
  url: string
}

interface ConfigBlock {
  label: string
  file?: string
  code: string
}

export interface McpCatalogDetail extends McpCatalogEntry {
  /** Ready-to-save server entry parsed from the setup snippet, when found. */
  suggested?: Omit<McpInput, 'targets'>
  /** Raw install snippet for display (copyable). */
  snippet?: string
  /** All setup configs the directory lists (Claude, VS Code, …). */
  configs?: ConfigBlock[]
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(TIMEOUT) })
  if (!res.ok) throw new Error(`${url} responded with ${res.status}`)
  return res.text()
}

function decode(value: string): string {
  return value
    .replace(/<!-- -->/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, '\'')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .trim()
}

function parseTags(card: string): string[] {
  const tags: string[] = []
  // Transport and language chips: <span …>…</svg>stdio</span> or <span …>Python</span>.
  const chipRow = card.match(/<div class="flex flex-wrap items-center gap-1\.5 mb-3">([\s\S]*?)<\/div>/)?.[1]
    ?? card.match(/<div class="flex flex-wrap items-center gap-1\.5[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? ''
  for (const match of chipRow.matchAll(/>([A-Za-z][A-Za-z0-9 .+-]{1,24})<\/span>/g)) {
    const tag = decode(match[1]!)
    if (!tags.includes(tag)) tags.push(tag)
  }
  return tags
}

/** Searches the agenticskills MCP directory. Empty query returns the featured/first page entries. */
export async function searchMcpCatalog(query: string): Promise<McpCatalogEntry[]> {
  const html = await getText('https://agenticskills.io/mcp')
  const cards = html.split('href="/mcp/').slice(1)
  const needle = query.trim().toLowerCase()
  const seen = new Set<string>()
  const out: McpCatalogEntry[] = []

  for (const card of cards) {
    const slug = card.slice(0, card.indexOf('"'))
    if (!slug || slug.includes('/') || slug === 'category' || seen.has(slug)) continue
    seen.add(slug)
    const name = decode(card.match(/<h3[^>]*>(.*?)<\/h3>/)?.[1] ?? '')
    if (!name) continue
    const desc = decode(card.match(/line-clamp-2[^>]*>(.*?)<\/p>/)?.[1] ?? '')
    const compactAuthor = card.match(/by\s*([^<·]+?)\s*(?:<!-- -->)?\s*(?:·|<)/)?.[1]?.trim()
    const author = decode(card.match(/by\s*(?:<!-- -->)?\s*<span[^>]*>(.*?)<\/span>/)?.[1] ?? compactAuthor ?? '')
    // Category: the muted label chip that is not a transport/tag hint.
    // Category sits in its own flex row after the transport/tag chips, or
    // after a '·' in the compact by-line of the smaller cards.
    const categoryRow = card.match(/mb-4 flex-1">\s*<span[^>]*>([^<]+)<\/span>/)?.[1]
    const category = decode(categoryRow ?? card.match(/by\s*[^<·]+·\s*([^<]+?)\s*<\/p>/)?.[1] ?? '')
    const popularity = card.match(/lucide-(?:star|users|eye).*?<\/svg>\s*([^<]+)/)?.[1]?.trim()
    const official = /Official/.test(card)
    const verified = /Verified/.test(card)
    const tags = parseTags(card)
    if (needle && !`${slug} ${name} ${desc} ${author} ${category} ${tags.join(' ')}`.toLowerCase().includes(needle)) continue
    out.push({ slug, name, author, description: desc, category, official, verified, tags, popularity, url: `https://agenticskills.io/mcp/${slug}` })
  }
  return out.slice(0, 60)
}

/** Loads one directory entry and tries to turn its setup snippet into a server config. */
export async function getMcpCatalogDetail(slug: string): Promise<McpCatalogDetail> {
  if (!/^[a-z0-9-]+$/i.test(slug)) throw createError({ statusCode: 400, statusMessage: 'Invalid slug' })
  const html = await getText(`https://agenticskills.io/mcp/${encodeURIComponent(slug)}`)
  const name = decode(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? slug)
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
  const author = decode(html.match(/"author":\{"@type":"[^"]*","name":"([^"]+)"/)?.[1] ?? '')
  // The page embeds "related" servers too; only read the config blocks of
  // this server's own payload (between its slug and the related list).
  const ownStart = html.indexOf(`\\"slug\\":\\"${slug}\\"`)
  const ownEnd = ownStart === -1 ? -1 : html.indexOf('\\"related\\"', ownStart)
  const ownHtml = ownStart === -1 ? html : html.slice(ownStart, ownEnd === -1 ? undefined : ownEnd)
  const configs = extractConfigs(ownHtml)
  const snippet = configs[0]?.code
  const suggested = parseConfigs(slug, configs)
  return {
    slug,
    name,
    author,
    description,
    official: /Official/.test(html),
    verified: /Verified/.test(html),
    tags: [],
    url: `https://agenticskills.io/mcp/${slug}`,
    snippet,
    suggested,
    configs
  }
}

/**
 * The directory embeds setup snippets in the Next.js flight payload as
 * {"label":"…","code":"…"} (and sometimes "file"). They are double-escaped,
 * so we unescape the whole payload once and then match plain JSON objects.
 */
export function extractConfigs(html: string): ConfigBlock[] {
  // Flight payloads escape quotes as \" and backslashes as \\; undo both.
  const unescaped = html.replace(/\\\\/g, '\\').replace(/\\"/g, '"')
  const blocks: ConfigBlock[] = []
  for (const match of unescaped.matchAll(/\{"label":"([^"]+)",(?:\s*"file":"([^"]+)",)?\s*"code":"((?:[^"\\]|\\.)*)"\}/g)) {
    try {
      blocks.push({ label: match[1]!, file: match[2], code: JSON.parse(`"${match[3]}"`) as string })
    } catch {
      // ignore malformed block
    }
  }
  return blocks
}

/** Turns a CLI setup command into a config entry when possible (`claude mcp add …`). */
function parseCliSnippet(slug: string, code: string): Omit<McpInput, 'targets'> | undefined {
  const tokens = code.match(/"[^"]*"|\S+/g)?.map(t => t.replace(/^"|"$/g, '')) ?? []
  if (tokens[0] !== 'claude' && !tokens.includes('mcp')) return undefined
  const addAt = tokens.indexOf('add')
  if (addAt === -1) return undefined
  // Flags may come before the server name; skip them to find it.
  let nameAt = addAt + 1
  while (nameAt < tokens.length && tokens[nameAt]!.startsWith('-')) nameAt += 2
  const name = tokens[nameAt]
  if (!name) return undefined

  let transport: 'stdio' | 'http' | 'sse' = 'stdio'
  let url: string | undefined
  const headers: Record<string, string> = {}
  for (let i = addAt + 1; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t === '--transport' && tokens[i + 1]) {
      transport = tokens[i + 1] as 'http' | 'sse'
      i++
    } else if (t === '--header' && tokens[i + 1]) {
      const [k, ...rest] = tokens[i + 1]!.split(':')
      if (k) headers[k.trim()] = rest.join(':').trim()
      i++
    } else if (t === '--') {
      const rest = tokens.slice(i + 1)
      if (!rest.length) return undefined
      return { name: slug, transport: 'stdio', command: rest[0], args: rest.slice(1) }
    } else if (/^https?:\/\//.test(t)) url = t
  }
  if (url) return { name: slug, transport, url, headers: Object.keys(headers).length ? headers : undefined }
  return undefined
}

/** Builds a server entry from the listed config blocks (JSON or `claude mcp add`). */
export function parseConfigs(slug: string, blocks: ConfigBlock[]): Omit<McpInput, 'targets'> | undefined {
  const ordered = [...blocks].sort((a, b) => Number(b.label.toLowerCase().includes('local')) - Number(a.label.toLowerCase().includes('local')))
  for (const block of ordered) {
    const text = block.code.trim()
    // Some blocks are only the inner object (`"mcpServers": { … }`).
    const wrapped = text.startsWith('"mcpServers"') ? `{ ${text} }` : text
    try {
      const json = JSON.parse(wrapped) as Record<string, unknown>
      const servers = (json.mcpServers ?? json.servers ?? json) as Record<string, unknown>
      const isMcpFile = /mcp|claude/i.test(block.file ?? '') || json.mcpServers !== undefined
      if (!isMcpFile && !(slug in servers)) continue
      const entry = (servers[slug] ?? Object.values(servers)[0]) as Record<string, unknown> | undefined
      if (entry && typeof entry === 'object') {
        const url = (entry.url ?? entry.serverUrl ?? entry.httpUrl) as string | undefined
        const command = typeof entry.command === 'string' ? entry.command : undefined
        const args = Array.isArray(entry.args) ? entry.args.map(String) : undefined
        const headers = entry.headers as Record<string, string> | undefined
        if (url) return { name: slug, transport: 'http', url, headers }
        if (command) return { name: slug, transport: 'stdio', command, args }
      }
    } catch {
      const cli = parseCliSnippet(slug, text)
      if (cli) return cli
    }
  }
  return undefined
}
