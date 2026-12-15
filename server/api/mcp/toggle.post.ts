import type { AgentId } from '#shared/types'
import { assertMcpAgent, assertServerName } from '../../utils/mcp-config'
import { setServerDisabled } from '../../utils/mcp-ops'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ agent: AgentId, name: string, disabled: boolean }>(event)
  const agent = assertMcpAgent(body?.agent)
  const name = assertServerName(body?.name)
  return setServerDisabled(agent, name, !!body.disabled)
})
