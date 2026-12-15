import type { SkillInput } from '#shared/types'
import { assertAgentId } from '../../../utils/agents'
import { saveSkill } from '../../../utils/skill-ops'

export default defineEventHandler(async (event) => {
  const agent = assertAgentId(getRouterParam(event, 'agent'))
  const id = getRouterParam(event, 'id')!
  const body = await readBody<SkillInput>(event)
  return saveSkill(body, { agent, id })
})
