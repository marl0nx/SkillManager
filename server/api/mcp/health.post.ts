import type { McpInput } from '#shared/types'
import { healthCheckServer } from '../../utils/mcp-runtime'

/** POST /api/mcp/health — one-shot MCP initialize handshake against a server definition. */
export default defineEventHandler(async (event) => {
  const body = await readBody<Pick<McpInput, 'transport' | 'command' | 'args' | 'env' | 'url' | 'headers'>>(event)
  return healthCheckServer(body)
})
