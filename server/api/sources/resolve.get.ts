import { resolveAgenticSkill } from '../../utils/sources'

/** GET /api/sources/resolve?slug=frontend-design resolves an agenticskills listing to its git source. */
export default defineEventHandler(async (event) => {
  const slug = String(getQuery(event).slug ?? '')
  if (!slug) throw createError({ statusCode: 400, statusMessage: 'slug is required' })
  return resolveAgenticSkill(slug)
})
