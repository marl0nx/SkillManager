import { listAllSkills } from '../../utils/skill-store'

/** Distinct tags with usage counts. */
export default defineEventHandler(() => {
  const counts = new Map<string, number>()
  for (const skill of listAllSkills()) {
    for (const tag of skill.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name))
})
