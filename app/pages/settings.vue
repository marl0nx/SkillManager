<script setup lang="ts">
import { AGENT_TINTS } from '~/utils/agent-icons'

const { agents } = useAgents()
const { managed } = useHeartbeat()

const AGENTS_COUNT = 8
const home = computed(() => agents.value.find(a => a.id === 'global')?.dir ?? '.agents/skills')
const { data: info } = useFetch<{ version: string }>('/api/system/info')
</script>

<template>
  <div class="px-5 md:px-10 py-7 md:py-10 max-w-4xl mx-auto flex flex-col gap-8">
    <header class="pb-5 border-b border-default">
      <h1 class="font-display text-4xl md:text-[2.75rem] font-semibold text-highlighted">
        Settings
      </h1>
      <p class="text-sm text-muted mt-2 max-w-xl">
        Skill Manager works directly on the filesystem. No database, no cloud.
      </p>
    </header>

    <section class="rounded-xl border border-default bg-elevated/45 p-5">
      <h2 class="flex items-center gap-2 font-medium text-highlighted mb-2">
        <UIcon
          name="i-lucide-folder-tree"
          class="size-4 text-primary"
        /> Agent directories
      </h2>
      <div class="divide-y divide-default">
        <div
          v-for="agent in agents"
          :key="agent.id"
          class="flex items-center justify-between py-3 gap-4"
        >
          <div class="flex items-center gap-3 min-w-0">
            <span class="size-8 rounded-lg border border-default bg-default/60 flex items-center justify-center shrink-0">
              <span :class="['inline-flex', agent.installed ? AGENT_TINTS[agent.id] : 'text-dimmed']">
                <AgentLogo
                  :agent="agent.id"
                  class="size-4"
                />
              </span>
            </span>
            <div class="min-w-0">
              <p class="text-sm font-medium text-highlighted">
                {{ agent.name }}
              </p>
              <p class="text-xs font-mono text-muted truncate">
                ~/{{ agent.dir }}
              </p>
            </div>
          </div>
          <UBadge
            v-if="agent.canonical"
            color="primary"
            variant="subtle"
            size="sm"
          >
            canonical store
          </UBadge>
          <UBadge
            v-else
            :color="agent.installed ? 'success' : 'neutral'"
            variant="subtle"
            size="sm"
          >
            {{ agent.installed ? 'detected' : 'not found' }}
          </UBadge>
        </div>
      </div>
    </section>

    <section class="rounded-xl border border-default bg-elevated/45 p-5">
      <h2 class="flex items-center gap-2 font-medium text-highlighted mb-4">
        <UIcon
          name="i-lucide-info"
          class="size-4 text-primary"
        /> About
      </h2>
      <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div>
          <dt class="text-muted">
            Version
          </dt>
          <dd class="font-mono">
            {{ info?.version ?? '0.0.0' }}
          </dd>
        </div>
        <div>
          <dt class="text-muted">
            Session
          </dt>
          <dd>{{ managed ? 'Managed by skillmgr open' : 'Standalone (dev server)' }}</dd>
        </div>
        <div>
          <dt class="text-muted">
            Supported agents
          </dt>
          <dd>{{ AGENTS_COUNT }} + global store</dd>
        </div>
        <div>
          <dt class="text-muted">
            Global store
          </dt>
          <dd class="font-mono truncate">
            ~/{{ home }}
          </dd>
        </div>
      </dl>
    </section>
  </div>
</template>
