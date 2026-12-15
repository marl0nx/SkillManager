import type { InstallInput } from '#shared/types'
import { installSkill } from '../../utils/skill-install'

export default defineEventHandler(async (event) => {
  const body = await readBody<InstallInput>(event)
  if (!body?.ref) throw createError({ statusCode: 400, statusMessage: 'ref is required' })
  return installSkill(body)
})
