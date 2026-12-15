import type { AgentId, McpInput, McpServer } from '#shared/types'
import { MCP_AGENTS, assertMcpAgent, assertServerName, getServer, readAgentServers, toRawEntry, writeAgentServers } from './mcp-config'

type Agent = Exclude<AgentId, 'global'>

/** Adds or replaces a server entry in one agent's config. */
export function saveServerToAgent(agent: Agent, input: McpInput): void {
  const { entries } = readAgentServers(agent)
  entries[input.name] = toRawEntry(agent, input)
  writeAgentServers(agent, entries)
}

/** Creates or updates a server in every target agent. */
export function saveServer(input: McpInput): { name: string, agents: Agent[] } {
  const name = assertServerName(input.name)
  const targets = [...new Set(input.targets)].filter(a => a !== 'global').map(assertMcpAgent)
  if (!targets.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one target agent' })
  if (input.transport === 'stdio' && !input.command?.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'command is required for stdio servers' })
  }
  if (input.transport !== 'stdio' && !input.url?.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'url is required for http/sse servers' })
  }
  for (const agent of targets) saveServerToAgent(agent, { ...input, name })
  return { name, agents: targets }
}

/** Removes a server entry from one agent. Returns whether it existed. */
export function removeServer(agent: Agent, name: string): boolean {
  const { entries } = readAgentServers(agent)
  if (!(name in entries)) return false
  const { [name]: _removed, ...rest } = entries
  writeAgentServers(agent, rest)
  return true
}

/** Removes a server from every agent that has it. */
export function removeServerEverywhere(name: string): Agent[] {
  const removed: Agent[] = []
  for (const agent of MCP_AGENTS) {
    if (removeServer(agent, name)) removed.push(agent)
  }
  return removed
}

/**
 * Copies a server entry to other agents. When `disabled` is given, the
 * target entry is enabled or disabled accordingly.
 */
export function syncServer(name: string, from: Agent, targets: Agent[], disabled?: boolean): Agent[] {
  const source = getServer(from, name)
  if (!source) throw createError({ statusCode: 404, statusMessage: `${name} does not exist in ${from}` })
  const done: Agent[] = []
  for (const target of targets) {
    if (target === from) continue
    const agent = assertMcpAgent(target)
    const input: McpInput = {
      name,
      transport: source.transport,
      command: source.command,
      args: source.args,
      url: source.url,
      env: source.env,
      headers: source.headers,
      targets: [agent],
      disabled: disabled ?? source.disabled
    }
    saveServerToAgent(agent, input)
    done.push(agent)
  }
  return done
}

/** Enables or disables an entry where the agent supports a flag. */
export function setServerDisabled(agent: Agent, name: string, disabled: boolean): McpServer {
  const { entries } = readAgentServers(agent)
  const entry = entries[name]
  if (!entry) throw createError({ statusCode: 404, statusMessage: `${name} does not exist in ${agent}` })
  const server = getServer(agent, name)!
  if (!server.hasEnabledFlag) {
    throw createError({ statusCode: 400, statusMessage: `${agent} has no enable/disable flag for MCP servers` })
  }
  if (agent === 'opencode') entry.enabled = !disabled
  else entry.disabled = disabled
  writeAgentServers(agent, entries)
  return getServer(agent, name)!
}
