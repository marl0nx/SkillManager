import type { AgentId } from '#shared/types'
import { assertMcpAgent, assertServerName } from '../../utils/mcp-config'
import { syncServer } from '../../utils/mcp-ops'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ name: string, from: AgentId, targets: AgentId[], disabled?: boolean }>(event)
  const name = assertServerName(body?.name)
  const from = assertMcpAgent(body?.from)
  const targets = (body.targets ?? []).map(assertMcpAgent)
  return { name, synced: syncServer(name, from, targets, body.disabled) }
})
