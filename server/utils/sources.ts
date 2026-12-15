import type { SourceSkill } from '#shared/types'

/**
 * Skill discovery across directories and git repositories.
 * Everything here only reads metadata; installation happens in `skill-install.ts`.
 */

const UA = { 'user-agent': 'skillmgr (+https://github.com/skillmgr/skillmgr)' }
const TIMEOUT = 15_000

async function getText(url: string, accept = '*/*'): Promise<string> {
  const res = await fetch(url, {
    headers: { ...UA, accept },
    signal: AbortSignal.timeout(TIMEOUT)
  })
  if (!res.ok) throw new Error(`${url} responded with ${res.status}`)
  return res.text()
}

async function getJson<T>(url: string): Promise<T> {
  return JSON.parse(await getText(url, 'application/json')) as T
}

export interface SearchResult {
  source: SourceSkill['source']
  results: SourceSkill[]
  error?: string
}

/** skills.sh exposes a public search endpoint that returns installable `owner/repo/skill` ids. */
export async function searchSkillsSh(query: string): Promise<SourceSkill[]> {
  const data = await getJson<{
    skills?: Array<{ id: string, source: string, skillId: string, name: string, installs?: number }>
  }>(`https://skills.sh/api/search?q=${encodeURIComponent(query)}`)

  return (data.skills ?? []).slice(0, 40).map((skill) => {
    const [owner] = skill.source.split('/')
    return {
      ref: `${skill.source}@${skill.skillId}`,
      name: skill.name,
      description: `${formatCount(skill.installs ?? 0)} installs`,
      author: owner,
      repo: skill.source,
      subdir: skill.skillId,
      url: `https://skills.sh/${skill.source}/${skill.skillId}`,
      stars: formatCount(skill.installs ?? 0),
      source: 'skills.sh' as const
    }
  })
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

/**
 * agenticskills.io has no public API. The directory page lists curated skills;
 * each skill page carries the GitHub source and the install reference.
 */
export async function searchAgenticSkills(query: string): Promise<SourceSkill[]> {
  const html = await getText('https://agenticskills.io/skills')
  const cards = html.split('href="/skills/').slice(1)
  const results: SourceSkill[] = []
  const needle = query.trim().toLowerCase()

  for (const card of cards) {
    const slug = card.slice(0, card.indexOf('"'))
    if (!slug || slug.includes('/')) continue
    const title = decode(card.match(/<h3[^>]*>(.*?)<\/h3>/)?.[1] ?? slug)
    const desc = decode(card.match(/line-clamp-2[^>]*>(.*?)<\/p>/)?.[1] ?? '')
    const author = decode(card.match(/by<!-- --> <span[^>]*>(.*?)<\/span>/)?.[1] ?? '')
    const category = decode(card.match(/bg-white text-\[var\(--mute-1\)\]">(.*?)<\/span>/)?.[1] ?? '')
    const stars = card.match(/lucide-star.*?<\/svg>([^<]+)/)?.[1]
    if (needle && !`${slug} ${title} ${desc} ${author} ${category}`.toLowerCase().includes(needle)) continue
    results.push({
      ref: `agenticskills:${slug}`,
      name: title,
      description: desc,
      author,
      url: `https://agenticskills.io/skills/${slug}`,
      stars,
      category,
      source: 'agenticskills'
    })
  }
  return results.slice(0, 40)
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

/** Resolves an agenticskills slug to the upstream git reference shown on its page. */
export async function resolveAgenticSkill(slug: string): Promise<SourceSkill> {
  const html = await getText(`https://agenticskills.io/skills/${encodeURIComponent(slug)}`)
  const install = html.match(/npx skills add ([a-z0-9_.-]+\/[a-z0-9_.-]+@[a-z0-9_.-]+)/i)?.[1]
  const tree = html.match(/https:\/\/github\.com\/([^/"\\ ]+)\/([^/"\\ ]+)\/tree\/[^/"]+\/([^"'\\ <]+)/)
  const title = decode(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? slug)
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')

  if (install) {
    const [repo, skill] = install.split('@')
    return {
      ref: install,
      name: title,
      description,
      author: repo!.split('/')[0],
      repo,
      subdir: skill,
      url: `https://agenticskills.io/skills/${slug}`,
      source: 'agenticskills'
    }
  }
  if (tree) {
    return {
      ref: `https://github.com/${tree[1]}/${tree[2]}.git`,
      name: title,
      description,
      author: tree[1],
      repo: `${tree[1]}/${tree[2]}`,
      subdir: tree[3],
      url: `https://agenticskills.io/skills/${slug}`,
      source: 'agenticskills'
    }
  }
  throw createError({ statusCode: 404, statusMessage: `Could not resolve source for ${slug}` })
}

export async function searchAll(query: string): Promise<SearchResult[]> {
  const q = query.trim()
  if (!q) return []
  const [skillsSh, agentic] = await Promise.allSettled([searchSkillsSh(q), searchAgenticSkills(q)])
  return [
    settled('skills.sh', skillsSh),
    settled('agenticskills', agentic)
  ]
}

function settled(source: SourceSkill['source'], result: PromiseSettledResult<SourceSkill[]>): SearchResult {
  if (result.status === 'fulfilled') return { source, results: result.value }
  return { source, results: [], error: result.reason instanceof Error ? result.reason.message : String(result.reason) }
}
