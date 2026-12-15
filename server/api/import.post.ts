import { assertAgentIds } from '../utils/agents'
import { importBundle, importZip } from '../utils/skill-transfer'
import type { ExportBundle } from '#shared/types'

const MAX_IMPORT_BYTES = 50 * 1024 * 1024

/**
 * Accepts either JSON (`{ bundle, targets, overwrite }`) or a raw zip body
 * with `?targets=claude,codex&overwrite=true`.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const contentType = getHeader(event, 'content-type') ?? ''

  if (contentType.includes('application/json')) {
    const body = await readBody<{ bundle: ExportBundle, targets: string[], overwrite?: boolean }>(event)
    return { imported: importBundle(body.bundle, assertAgentIds(body.targets), body.overwrite ?? false) }
  }

  const targets = assertAgentIds(String(query.targets ?? '').split(',').filter(Boolean))
  const raw = await readRawBody(event, false) as Buffer
  if (!raw || raw.length > MAX_IMPORT_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Archive is too large' })
  }
  return { imported: importZip(new Uint8Array(raw), targets, query.overwrite === 'true') }
})
