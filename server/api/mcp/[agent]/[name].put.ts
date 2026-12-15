import type { McpInput } from '#shared/types'
import { assertMcpAgent, assertServerName } from '../../../utils/mcp-config'
import { saveServerToAgent } from '../../../utils/mcp-ops'

export default defineEventHandler(async (event) => {
  const agent = assertMcpAgent(getRouterParam(event, 'agent'))
  const name = assertServerName(getRouterParam(event, 'name'))
  const body = await readBody<Omit<McpInput, 'targets'>>(event)
  saveServerToAgent(agent, { ...body, name, targets: [agent] })
  return { name, agent }
})
