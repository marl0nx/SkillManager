<script setup lang="ts">
import type { AgentId } from '#shared/types'
import { AGENT_TINTS, agentIcon } from '~/utils/agent-icons'

const props = defineProps<{
  agent: AgentId
  active?: boolean
  compact?: boolean
}>()

const { agents } = useAgents()
const info = computed(() => agents.value.find(a => a.id === props.agent))
const label = computed(() => info.value?.name ?? props.agent)
const short = computed(() => (props.compact ? label.value.split(' ')[0] : label.value))
</script>

<template>
  <UTooltip :text="agent === 'global' ? 'Global store · ~/.agents/skills' : `~/${info?.dir ?? label}`">
    <span
      class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none font-medium transition-colors"
      :class="active
        ? 'border-primary/30 bg-primary/10 text-primary'
        : 'border-default bg-elevated/60 text-toned'"
    >
      <UIcon
        :name="agentIcon(agent)"
        class="size-3"
        :class="active ? '' : AGENT_TINTS[agent]"
      />
      {{ short }}
    </span>
  </UTooltip>
</template>
