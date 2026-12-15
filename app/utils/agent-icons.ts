import type { AgentId } from '#shared/types'

/**
 * Per-agent icon and short glyph used in badges and agent rows.
 * Icons come from the bundled lucide + simple-icons collections.
 */
export const AGENT_ICONS: Record<AgentId, string> = {
  global: 'i-lucide-globe',
  claude: 'i-simple-icons-claude',
  opencode: 'i-simple-icons-opencode',
  codex: 'i-simple-icons-openai',
  cursor: 'i-simple-icons-cursor',
  windsurf: 'i-simple-icons-windsurf',
  cline: 'i-simple-icons-cline',
  gemini: 'i-simple-icons-googlegemini',
  copilot: 'i-simple-icons-githubcopilot'
}

/** Muted brand-ish tint per agent, used for the icon chip. */
export const AGENT_TINTS: Record<AgentId, string> = {
  global: 'text-primary',
  claude: 'text-ochre-500',
  opencode: 'text-ink-500',
  codex: 'text-moss-500',
  cursor: 'text-ink-400',
  windsurf: 'text-ink-400',
  cline: 'text-ink-400',
  gemini: 'text-umber-500',
  copilot: 'text-ink-500'
}

export function agentIcon(id: AgentId): string {
  return AGENT_ICONS[id] ?? 'i-lucide-box'
}
