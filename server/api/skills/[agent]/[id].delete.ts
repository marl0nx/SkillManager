import type { AgentId } from '#shared/types'
import { AGENTS, assertAgentId } from '../../../utils/agents'
import { removeSkill } from '../../../utils/skill-ops'

/** DELETE /api/skills/:agent/:id?all=true removes the skill from every location. */
export default defineEventHandler((event) => {
  const agent = assertAgentId(getRouterParam(event, 'agent'))
  const id = getRouterParam(event, 'id')!
  if (getQuery(event).all === 'true') {
    const removed: AgentId[] = []
    for (const target of ['global', ...AGENTS.map(a => a.id)] as AgentId[]) {
      if (removeSkill(target, id)) removed.push(target)
    }
    return { removed }
  }
  return { removed: removeSkill(agent, id) ? [agent] : [] }
})
