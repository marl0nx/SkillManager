import { runtimeState } from '../../utils/runtime-state'
import { listAgents } from '../../utils/agents'

export default defineEventHandler(() => {
  const state = runtimeState()
  return {
    version: '0.1.0',
    managed: state.managed,
    agents: listAgents()
  }
})
