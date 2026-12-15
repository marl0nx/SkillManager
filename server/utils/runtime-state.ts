/**
 * Lifecycle state for `skillmgr open`.
 * The CLI runs a local server and opens the browser. The page sends heartbeats
 * while it is open; when the page closes (or the terminal session ends), the
 * server shuts down. State lives in `globalThis` because Nitro may reload modules.
 */

interface RuntimeState {
  /** Started by the CLI and should exit when the page closes. */
  managed: boolean
  /** Last heartbeat from an open page, epoch ms. */
  lastSeen: number
  /** True once a page has connected at least once. */
  connected: boolean
  /** Set by the CLI after the server is listening; used to close the server. */
  shutdown: (() => void) | null
}

const state: RuntimeState = ((globalThis as { __skillmgr?: RuntimeState }).__skillmgr ??= {
  managed: false,
  lastSeen: 0,
  connected: false,
  shutdown: null
})

export function runtimeState(): RuntimeState {
  return state
}

export function markManaged(shutdown: () => void): void {
  state.managed = true
  state.lastSeen = Date.now()
  state.connected = false
  state.shutdown = shutdown
}

/** Called from the page. Returns whether the runtime is managed by the CLI. */
export function heartbeat(): { managed: boolean } {
  state.lastSeen = Date.now()
  state.connected = true
  return { managed: state.managed }
}

/**
 * Watches heartbeats and shuts down once the page has been silent for longer
 * than `graceMs`, but only after a page has connected once.
 */
export function watchHeartbeat(graceMs = 4000, intervalMs = 1000): () => void {
  const timer = setInterval(() => {
    if (!state.managed || !state.connected) return
    if (Date.now() - state.lastSeen > graceMs) {
      clearInterval(timer)
      state.shutdown?.()
    }
  }, intervalMs)
  return () => clearInterval(timer)
}
