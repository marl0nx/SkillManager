import { assertAgentId } from '../../../utils/agents'
import { readSkillDetail, toSummary } from '../../../utils/skill-store'

/** GET /api/skills/:agent/:id */
export default defineEventHandler((event) => {
  const agent = assertAgentId(getRouterParam(event, 'agent'))
  const id = getRouterParam(event, 'id')!
  const detail = readSkillDetail(agent, id)
  if (!detail) throw createError({ statusCode: 404, statusMessage: 'Skill not found' })
  return getQuery(event).summary ? toSummary(detail) : detail
})
