import { heartbeat } from '../../utils/runtime-state'

/** The page pings this endpoint every second while it is open. */
export default defineEventHandler(() => heartbeat())
