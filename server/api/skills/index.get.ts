import { listAllSkills } from '../../utils/skill-store'

/** All skills across every location, one entry per skill id. */
export default defineEventHandler(() => listAllSkills())
