<script setup lang="ts">
import type { AgentId } from '#shared/types'

/**
 * Brand mark for an agent, taken from the bundled Simple Icons collection
 * (CC0). `global` has no brand and falls back to a Lucide globe.
 * Marks are monochrome (`currentColor`) so they inherit the UI text color;
 * see README for the sources and trademark note.
 */
const props = withDefaults(defineProps<{
  agent: AgentId
}>(), {})

const BRAND: Partial<Record<AgentId, string>> = {
  claude: 'i-simple-icons-claude',
  opencode: 'i-simple-icons-opencode',
  codex: 'i-simple-icons-openai',
  cursor: 'i-simple-icons-cursor',
  windsurf: 'i-simple-icons-windsurf',
  cline: 'i-simple-icons-cline',
  gemini: 'i-simple-icons-googlegemini',
  copilot: 'i-simple-icons-githubcopilot'
}

const icon = computed(() => BRAND[props.agent] ?? 'i-lucide-globe')
</script>

<template>
  <UIcon
    :name="icon"
    aria-hidden="true"
  />
</template>
