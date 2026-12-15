import { runtimeState, watchHeartbeat } from '../utils/runtime-state'

/**
 * Starts the heartbeat watchdog for `skillmgr open`.
 * When SKILLMGR_MANAGED is set the CLI owns this server process: as soon as the
 * page has connected once and then stops sending heartbeats for a few seconds,
 * the process exits. In a plain `bun run dev` session nothing is managed.
 */
export default defineNitroPlugin((nitroApp) => {
  if (!process.env.SKILLMGR_MANAGED) return
  const state = runtimeState()
  state.managed = true
  state.shutdown = () => {
    // Do not unref the timer: it must keep the process alive until the exit fires.
    setTimeout(() => process.exit(0), 200)
    nitroApp.hooks.callHook('close').catch(() => {})
  }
  watchHeartbeat()
})
