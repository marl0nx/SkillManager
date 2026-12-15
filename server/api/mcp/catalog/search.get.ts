import { searchMcpCatalog } from '../../../utils/mcp-catalog'

/** GET /api/mcp/catalog/search?q=github */
export default defineEventHandler(async (event) => {
  const q = String(getQuery(event).q ?? '')
  try {
    return await searchMcpCatalog(q)
  } catch (error) {
    throw createError({ statusCode: 502, statusMessage: `Catalog unavailable: ${(error as Error).message}` })
  }
})
