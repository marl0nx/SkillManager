import { exportAsZip, buildExportBundle } from '../utils/skill-transfer'

/** GET /api/export?format=zip|json&ids=a,b */
export default defineEventHandler((event) => {
  const query = getQuery(event)
  const ids = typeof query.ids === 'string' && query.ids ? query.ids.split(',') : undefined
  if (query.format === 'json') {
    return buildExportBundle(ids)
  }
  const data = exportAsZip(ids)
  setHeader(event, 'content-type', 'application/zip')
  setHeader(event, 'content-disposition', 'attachment; filename="skillmgr-export.zip"')
  return data
})
