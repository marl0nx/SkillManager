import type { SkillInput } from '#shared/types'
import { saveSkill } from '../../utils/skill-ops'

/** Create or update a skill. */
export default defineEventHandler(async (event) => {
  const body = await readBody<SkillInput>(event)
  if (!body?.name || !body?.description) {
    throw createError({ statusCode: 400, statusMessage: 'name and description are required' })
  }
  return saveSkill(body)
})
