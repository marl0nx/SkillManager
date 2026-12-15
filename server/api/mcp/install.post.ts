import type { McpInput } from '#shared/types'
import { installServer } from '../../utils/mcp-runtime'

/** POST /api/mcp/install — fetches the package for a stdio server (no config write). */
export default defineEventHandler(async (event) => {
  const body = await readBody<Pick<McpInput, 'transport' | 'command' | 'args'>>(event)
  return installServer(body)
})
