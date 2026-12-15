import type { McpInput } from '#shared/types'

/** Client-side mirror of server/utils/mcp-catalog.ts types. */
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
  trustLevel?: string
  stars?: number
  githubUrl?: string
  tags: string[]
  url: string
}

export interface McpCatalogDetail extends McpCatalogEntry {
  suggested?: Omit<McpInput, 'targets'>
  snippet?: string
  configs?: Array<{ label: string, file?: string, code: string }>
  configSource?: string
}
