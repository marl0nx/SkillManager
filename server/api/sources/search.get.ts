import { searchAll } from '../../utils/sources'

/** Searches skills.sh and agenticskills.io in parallel. */
export default defineEventHandler((event) => {
  const q = String(getQuery(event).q ?? '')
  return searchAll(q)
})
