import type { AgentId, McpInput, McpServer, McpServerSummary } from '#shared/types'

/** MCP servers aggregated across every agent, backed by the local API. */
export function useMcp() {
  const servers = useState<McpServerSummary[]>('mcp-servers', () => [])
  const pending = useState('mcp-pending', () => false)
  const toast = useToast()

  async function refresh() {
    pending.value = true
    try {
      servers.value = await $fetch<McpServerSummary[]>('/api/mcp')
    } finally {
      pending.value = false
    }
  }

  async function getServer(agent: AgentId, name: string) {
    return $fetch<McpServer>(`/api/mcp/${agent}/${name}`)
  }

  async function save(input: McpInput, existing?: { agent: AgentId, name: string }) {
    if (existing) {
      await $fetch(`/api/mcp/${existing.agent}/${existing.name}`, { method: 'PUT', body: input })
    } else {
      await $fetch('/api/mcp', { method: 'POST', body: input })
    }
    await refresh()
    toast.add({ title: 'MCP server saved', description: `${input.name} → ${input.targets.join(', ')}`, color: 'success', icon: 'i-lucide-check' })
  }

  async function remove(agent: AgentId, name: string, all = false) {
    await $fetch(`/api/mcp/${agent}/${name}${all ? '?all=true' : ''}`, { method: 'DELETE' })
    await refresh()
    toast.add({ title: all ? 'Server removed from every agent' : `Removed from ${agent}`, icon: 'i-lucide-trash-2' })
  }

  async function sync(name: string, from: AgentId, targets: AgentId[]) {
    await $fetch('/api/mcp/sync', { method: 'POST', body: { name, from, targets } })
    await refresh()
    toast.add({ title: `Synced ${name}`, description: targets.join(', '), color: 'success', icon: 'i-lucide-check' })
  }

  async function toggle(agent: AgentId, name: string, disabled: boolean) {
    await $fetch('/api/mcp/toggle', { method: 'POST', body: { agent, name, disabled } })
    await refresh()
  }

  return { servers, pending, refresh, getServer, save, remove, sync, toggle }
}
