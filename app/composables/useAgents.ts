import type { AgentInfo } from '#shared/types'

export function useAgents() {
  const agents = useState<AgentInfo[]>('agents', () => [])
  const refresh = async () => {
    agents.value = await $fetch<AgentInfo[]>('/api/agents')
  }
  return { agents, refresh }
}
