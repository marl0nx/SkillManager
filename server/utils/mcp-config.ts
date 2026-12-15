import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml'
import type { AgentId, McpServer, McpServerSummary } from '#shared/types'

/**
 * MCP server entries live in a config file per agent, each with its own
 * location, format (JSON or TOML) and field names. This module knows those
 * per-agent differences and reads/writes entries while leaving the rest of
 * the file untouched.
 */

type Agent = Exclude<AgentId, 'global'>

interface AgentConfig {
  agent: Agent
  /** Path relative to the home directory. */
  file: string
  format: 'json' | 'toml'
  /** Top-level key holding the server map (JSON only). */
  key: string
  /** How this agent marks a disabled server, if at all. */
  disabledFlag?: 'disabled' | 'enabled'
  /** Field used for remote URLs. */
  urlField: 'url' | 'serverUrl' | 'httpUrl'
  /** Remote transport type names, if the agent requires a `type` field. */
  typeField?: boolean
  /** OpenCode nests servers under `mcp` and uses `type: local|remote`. */
  opencode?: boolean
}

/** Config layout per agent. Add a new agent by adding an entry here. */
export const MCP_CONFIGS: Record<Agent, AgentConfig> = {
  claude: { agent: 'claude', file: '.claude.json', format: 'json', key: 'mcpServers', urlField: 'url', typeField: true },
  opencode: { agent: 'opencode', file: '.config/opencode/opencode.json', format: 'json', key: 'mcp', urlField: 'url', typeField: true, opencode: true },
  codex: { agent: 'codex', file: '.codex/config.toml', format: 'toml', key: 'mcp_servers', urlField: 'url' },
  cursor: { agent: 'cursor', file: '.cursor/mcp.json', format: 'json', key: 'mcpServers', urlField: 'url', typeField: true },
  windsurf: { agent: 'windsurf', file: '.codeium/windsurf/mcp_config.json', format: 'json', key: 'mcpServers', urlField: 'serverUrl', disabledFlag: 'disabled' },
  cline: { agent: 'cline', file: '.cline/data/settings/cline_mcp_settings.json', format: 'json', key: 'mcpServers', urlField: 'url', typeField: true, disabledFlag: 'disabled' },
  gemini: { agent: 'gemini', file: '.gemini/settings.json', format: 'json', key: 'mcpServers', urlField: 'httpUrl' },
  copilot: { agent: 'copilot', file: '.copilot/mcp-config.json', format: 'json', key: 'mcpServers', urlField: 'url', typeField: true }
}

export const MCP_AGENTS = Object.keys(MCP_CONFIGS) as Agent[]

export function mcpConfigPath(agent: Agent): string {
  return join(homedir(), MCP_CONFIGS[agent].file)
}

type RawEntry = Record<string, unknown>

/** Reads the server map of an agent config. Returns an empty map when the file is missing. */
export function readAgentServers(agent: Agent): { entries: Record<string, RawEntry>, configExists: boolean } {
  const cfg = MCP_CONFIGS[agent]
  const file = mcpConfigPath(agent)
  if (!existsSync(file)) return { entries: {}, configExists: false }
  try {
    const raw = readFileSync(file, 'utf8')
    const data = cfg.format === 'toml' ? parseToml(raw) as Record<string, unknown> : JSON.parse(raw) as Record<string, unknown>
    const map = (cfg.opencode ? (data.mcp ?? data) : data[cfg.key]) as Record<string, RawEntry> | undefined
    return { entries: map && typeof map === 'object' ? map : {}, configExists: true }
  } catch {
    return { entries: {}, configExists: true }
  }
}

/** Normalises a raw config entry into the shared shape. */
export function normaliseEntry(agent: Agent, name: string, entry: RawEntry): McpServer {
  const cfg = MCP_CONFIGS[agent]
  const disabled = cfg.disabledFlag === 'disabled'
    ? entry.disabled === true
    : cfg.disabledFlag === 'enabled' ? entry.enabled === false : false

  let transport: McpServer['transport'] = 'stdio'
  const rawUrl = entry[cfg.urlField] ?? entry.url ?? entry.serverUrl ?? entry.httpUrl
  if (typeof rawUrl === 'string' && rawUrl) {
    const rawType = String(entry.type ?? '').toLowerCase()
    transport = rawType.includes('sse') ? 'sse' : 'http'
  } else if (cfg.opencode && entry.type === 'remote') {
    transport = 'http'
  }

  // OpenCode stores the whole argv in `command` as an array.
  const commandList = Array.isArray(entry.command) ? entry.command.map(String) : undefined
  const command = typeof entry.command === 'string' ? entry.command : commandList?.[0]
  const args = Array.isArray(entry.args)
    ? entry.args.map(String)
    : commandList && commandList.length > 1 ? commandList.slice(1) : undefined

  const env = asStringMap(entry.env)
  const headers = asStringMap(entry.headers)

  return {
    name,
    transport,
    command,
    args,
    url: typeof rawUrl === 'string' ? rawUrl : undefined,
    env,
    headers,
    disabled,
    hasEnabledFlag: !!cfg.disabledFlag,
    configPath: cfg.file,
    configExists: existsSync(mcpConfigPath(agent))
  }
}

function asStringMap(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = String(v)
  return Object.keys(out).length ? out : undefined
}

/** All servers of one agent. */
export function listAgentServers(agent: Agent): McpServer[] {
  const { entries } = readAgentServers(agent)
  return Object.entries(entries).map(([name, entry]) => normaliseEntry(agent, name, entry))
}

/** Aggregated view: one row per server name across all agents. */
export function listAllServers(): McpServerSummary[] {
  const byName = new Map<string, { server: McpServer, agent: Agent }[]>()
  for (const agent of MCP_AGENTS) {
    for (const server of listAgentServers(agent)) {
      const list = byName.get(server.name) ?? []
      list.push({ server, agent })
      byName.set(server.name, list)
    }
  }

  const summaries: McpServerSummary[] = []
  for (const [name, list] of [...byName.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const first = list[0]!.server
    const signature = (s: McpServer) => JSON.stringify([s.transport, s.command, s.args ?? [], s.url ?? ''])
    summaries.push({
      name,
      transport: first.transport,
      command: first.command,
      args: first.args,
      url: first.url,
      installedIn: list.map(x => x.agent),
      disabledIn: list.filter(x => x.server.disabled).map(x => x.agent),
      conflictsIn: list.filter(x => signature(x.server) !== signature(first)).map(x => x.agent),
      noFlagIn: list.filter(x => !x.server.hasEnabledFlag).map(x => x.agent)
    })
  }
  return summaries
}

/** Full entry (including env/headers) for one agent. */
export function getServer(agent: Agent, name: string): McpServer | null {
  const { entries } = readAgentServers(agent)
  const entry = entries[name]
  return entry ? normaliseEntry(agent, name, entry) : null
}

/** Writes the server map back into the agent's config, preserving every other key. */
export function writeAgentServers(agent: Agent, entries: Record<string, RawEntry>): void {
  const cfg = MCP_CONFIGS[agent]
  const file = mcpConfigPath(agent)
  mkdirSync(dirname(file), { recursive: true })

  let data: Record<string, unknown> = {}
  if (existsSync(file)) {
    try {
      const raw = readFileSync(file, 'utf8')
      data = (cfg.format === 'toml' ? parseToml(raw) : JSON.parse(raw)) as Record<string, unknown>
    } catch {
      // Do not overwrite a config we cannot parse.
      throw createError({ statusCode: 500, statusMessage: `Cannot parse ${cfg.file}; refusing to modify it` })
    }
  }

  if (cfg.opencode) {
    data.mcp = entries
  } else {
    data[cfg.key] = entries
  }

  const output = cfg.format === 'toml'
    ? stringifyToml(data)
    : `${JSON.stringify(data, null, 2)}\n`
  writeFileSync(file, output, 'utf8')
}

/** Converts a shared server shape into the agent's raw entry fields. */
export function toRawEntry(agent: Agent, input: {
  transport: McpServer['transport']
  command?: string
  args?: string[]
  url?: string
  env?: Record<string, string>
  headers?: Record<string, string>
  disabled?: boolean
}): RawEntry {
  const cfg = MCP_CONFIGS[agent]
  const entry: RawEntry = {}

  if (cfg.opencode) {
    if (input.transport === 'stdio') {
      entry.type = 'local'
      entry.command = [input.command, ...(input.args ?? [])].filter(Boolean)
      if (input.disabled) entry.enabled = false
      else entry.enabled = true
    } else {
      entry.type = 'remote'
      entry.url = input.url
      if (input.headers) entry.headers = input.headers
      if (input.disabled) entry.enabled = false
    }
    if (input.env) entry.environment = input.env
    return entry
  }

  if (input.transport === 'stdio') {
    entry.command = input.command
    if (input.args?.length) entry.args = input.args
    if (input.env) entry.env = input.env
  } else {
    entry[cfg.urlField] = input.url
    if (cfg.typeField) entry.type = input.transport === 'sse' ? 'sse' : 'http'
    if (input.headers) entry.headers = input.headers
  }
  if (cfg.disabledFlag === 'disabled') entry.disabled = !!input.disabled
  return entry
}

/** Names are used as config keys; keep them simple and safe. */
export function assertServerName(name: unknown): string {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name)) {
    throw createError({ statusCode: 400, statusMessage: `Invalid server name: ${String(name)}` })
  }
  return name
}

export function isMcpAgent(id: unknown): id is Agent {
  return typeof id === 'string' && MCP_AGENTS.includes(id as Agent)
}

export function assertMcpAgent(id: unknown): Agent {
  if (!isMcpAgent(id)) throw createError({ statusCode: 400, statusMessage: `Unknown agent: ${String(id)}` })
  return id
}
