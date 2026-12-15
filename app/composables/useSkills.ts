import type { AgentId, SkillDetail, SkillInput, SkillSummary } from '#shared/types'

/** Shared skills list + mutations, backed by the local API. */
export function useSkills() {
  const skills = useState<SkillSummary[]>('skills', () => [])
  const pending = useState('skills-pending', () => false)
  const toast = useToast()

  async function refresh() {
    pending.value = true
    try {
      skills.value = await $fetch<SkillSummary[]>('/api/skills')
    } finally {
      pending.value = false
    }
  }

  async function getDetail(agent: AgentId, id: string) {
    return $fetch<SkillDetail>(`/api/skills/${agent}/${id}`)
  }

  async function save(input: SkillInput, existing?: { agent: AgentId, id: string }) {
    const result = existing
      ? await $fetch<{ id: string, agents: AgentId[] }>(`/api/skills/${existing.agent}/${existing.id}`, { method: 'PUT', body: input })
      : await $fetch<{ id: string, agents: AgentId[] }>('/api/skills', { method: 'POST', body: input })
    await refresh()
    toast.add({ title: 'Skill saved', description: `${result.id} → ${result.agents.join(', ')}`, color: 'success', icon: 'i-lucide-check' })
    return result
  }

  async function remove(agent: AgentId, id: string, all = false) {
    await $fetch(`/api/skills/${agent}/${id}${all ? '?all=true' : ''}`, { method: 'DELETE' })
    await refresh()
    toast.add({ title: all ? 'Skill deleted everywhere' : `Removed from ${agent}`, icon: 'i-lucide-trash-2' })
  }

  return { skills, pending, refresh, getDetail, save, remove }
}
