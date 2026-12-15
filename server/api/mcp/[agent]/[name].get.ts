import { assertMcpAgent, getServer } from '../../../utils/mcp-config'

export default defineEventHandler((event) => {
  const agent = assertMcpAgent(getRouterParam(event, 'agent'))
  const name = getRouterParam(event, 'name')!
  const server = getServer(agent, name)
  if (!server) throw createError({ statusCode: 404, statusMessage: 'Server not found' })
  return server
})
