import type { McpInput } from '#shared/types'
import { saveServer } from '../../utils/mcp-ops'

export default defineEventHandler(async (event) => {
  const body = await readBody<McpInput>(event)
  if (!body?.name) throw createError({ statusCode: 400, statusMessage: 'name is required' })
  return saveServer(body)
})
