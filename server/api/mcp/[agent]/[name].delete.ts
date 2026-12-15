import { assertMcpAgent } from '../../../utils/mcp-config'
import { removeServer, removeServerEverywhere } from '../../../utils/mcp-ops'

export default defineEventHandler((event) => {
  const agent = assertMcpAgent(getRouterParam(event, 'agent'))
  const name = getRouterParam(event, 'name')!
  if (getQuery(event).all === 'true') {
    return { removed: removeServerEverywhere(name) }
  }
  return { removed: removeServer(agent, name) ? [agent] : [] }
})
