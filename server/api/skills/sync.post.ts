import type { SyncInput } from '#shared/types'
import { assertAgentId, assertAgentIds, assertSkillId } from '../../utils/agents'
import { syncSkill } from '../../utils/skill-ops'

export default defineEventHandler(async (event) => {
  const body = await readBody<SyncInput>(event)
  const id = assertSkillId(body?.id)
  const from = assertAgentId(body?.from)
  const targets = assertAgentIds(body?.targets)
  return { id, synced: syncSkill(id, from, targets, body.mode ?? 'copy', body.overwrite ?? false) }
})
