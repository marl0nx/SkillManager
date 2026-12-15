import { searchSkillCatalog } from '../../../utils/skill-catalog'

/** GET /api/skills/catalog/search?q=react */
export default defineEventHandler(async (event) => {
  const q = String(getQuery(event).q ?? '')
  try {
    return await searchSkillCatalog(q)
  } catch (error) {
    throw createError({ statusCode: 502, statusMessage: `Catalog unavailable: ${(error as Error).message}` })
  }
})
