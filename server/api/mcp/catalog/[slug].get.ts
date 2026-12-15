import { getMcpCatalogDetail } from '../../../utils/mcp-catalog'

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')!
  try {
    return await getMcpCatalogDetail(slug)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    throw createError({ statusCode: 502, statusMessage: `Catalog unavailable: ${(error as Error).message}` })
  }
})
