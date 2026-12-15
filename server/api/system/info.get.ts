import { readFileSync } from 'node:fs'
import { runtimeState } from '../../utils/runtime-state'
import { listAgents } from '../../utils/agents'

// In the production build this file is bundled elsewhere, so the path to
// package.json is not stable; fall back to the build-time constant.
const VERSION = '0.1.0'

function packageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version?: string }
    return pkg.version ?? VERSION
  } catch {
    return VERSION
  }
}

export default defineEventHandler(() => {
  const state = runtimeState()
  return {
    version: packageVersion(),
    managed: state.managed,
    agents: listAgents()
  }
})
