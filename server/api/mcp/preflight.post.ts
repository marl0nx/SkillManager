import type { McpInput } from '#shared/types'
import { preflightServer } from '../../utils/mcp-runtime'

/** POST /api/mcp/preflight — checks the command and resolves a pinned version. */
export default defineEventHandler(async (event) => {
  const body = await readBody<Pick<McpInput, 'transport' | 'command' | 'args'>>(event)
  return preflightServer(body)
})
