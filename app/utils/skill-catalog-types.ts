import type { SourceSkill } from '#shared/types'

export interface SkillCatalogEntry extends SourceSkill {
  slug: string
  quality?: string
  license?: string
  platforms?: string[]
  installCommand?: string
  lastUpdated?: string
}
