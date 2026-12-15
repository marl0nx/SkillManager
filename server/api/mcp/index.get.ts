import { listAllServers } from '../../utils/mcp-config'

/** All MCP servers across every agent, aggregated by name. */
export default defineEventHandler(() => listAllServers())
