<script setup lang="ts">
import type { AgentId, SkillDetail, SkillSummary } from '#shared/types'
import { agentIcon } from '~/utils/agent-icons'

const { skills, pending, refresh, getDetail, remove } = useSkills()
const { agents, refresh: refreshAgents } = useAgents()

const query = ref('')
const agentFilter = ref<AgentId | 'all'>('all')
const tagFilter = ref<string | null>(null)
const sort = ref<'name' | 'updated'>('name')

const editorOpen = ref(false)
const editing = ref<SkillDetail | null>(null)
const syncOpen = ref(false)
const syncing = ref<SkillSummary | null>(null)
const deleting = ref<SkillSummary | null>(null)
const deleteBusy = ref(false)
const page = ref(1)
const pageSize = 12

const allTags = computed(() => {
  const counts = new Map<string, number>()
  for (const skill of skills.value) for (const tag of skill.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return skills.value
    .filter(s => agentFilter.value === 'all' || s.installedIn.includes(agentFilter.value))
    .filter(s => !tagFilter.value || s.tags.includes(tagFilter.value))
    .filter(s => !q || `${s.id} ${s.name} ${s.description} ${s.tags.join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => sort.value === 'updated'
      ? b.updatedAt.localeCompare(a.updatedAt)
      : a.name.localeCompare(b.name))
})

const paged = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))

// Any filter change returns to the first page.
watch([query, agentFilter, tagFilter, sort], () => {
  page.value = 1
})

const stats = computed(() => ({
  total: skills.value.length,
  global: skills.value.filter(s => s.installedIn.includes('global')).length,
  conflicts: skills.value.filter(s => s.conflictsIn.length).length
}))

function clearFilters() {
  query.value = ''
  agentFilter.value = 'all'
  tagFilter.value = null
}

async function openEditor(skill?: SkillSummary) {
  editing.value = skill ? await getDetail(skill.agent, skill.id) : null
  editorOpen.value = true
}

function openSync(skill: SkillSummary) {
  syncing.value = skill
  syncOpen.value = true
}

async function confirmDelete() {
  if (!deleting.value) return
  deleteBusy.value = true
  try {
    await remove(deleting.value.agent, deleting.value.id, true)
    deleting.value = null
  } finally {
    deleteBusy.value = false
  }
}

async function rescan() {
  await Promise.all([refresh(), refreshAgents()])
}
</script>

<template>
  <div class="px-5 md:px-10 py-7 md:py-10 max-w-7xl mx-auto">
    <header class="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-default">
      <div class="min-w-0">
        <h1 class="font-display text-4xl md:text-[2.75rem] font-semibold text-highlighted">
          Skills
        </h1>
        <p class="text-sm text-muted mt-2 max-w-xl">
          {{ stats.total }} skills on disk. {{ stats.global }} live in the global store and are linked into agents that use them.
          <span
            v-if="stats.conflicts"
            class="text-warning-600 dark:text-warning-400"
          >{{ stats.conflicts }} have copies that differ between agents.</span>
        </p>
      </div>
      <div class="flex gap-2 shrink-0">
        <UButton
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="outline"
          :loading="pending"
          label="Rescan"
          @click="rescan"
        />
        <UButton
          icon="i-lucide-plus"
          label="New skill"
          @click="openEditor()"
        />
      </div>
    </header>

    <div class="flex flex-col gap-3 py-5">
      <div class="flex flex-wrap gap-2 items-center">
        <UInput
          v-model="query"
          icon="i-lucide-search"
          placeholder="Search names, descriptions and tags"
          class="w-full sm:w-96"
          size="lg"
        />
        <USelect
          v-model="sort"
          :items="[{ label: 'By name', value: 'name' }, { label: 'Recently updated', value: 'updated' }]"
          class="w-48"
          size="lg"
        />
      </div>

      <div
        class="flex flex-wrap gap-1.5 items-center"
        role="group"
        aria-label="Filter by agent"
      >
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
          :class="agentFilter === 'all'
            ? 'border-primary/30 bg-primary/10 text-primary'
            : 'border-default bg-elevated/50 text-toned hover:text-highlighted hover:border-accented'"
          @click="agentFilter = 'all'"
        >
          All agents
        </button>
        <button
          v-for="agent in agents"
          :key="agent.id"
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
          :class="[
            agentFilter === agent.id
              ? 'border-primary/30 bg-primary/10 text-primary'
              : 'border-default bg-elevated/50 text-toned hover:text-highlighted hover:border-accented',
            !agent.installed ? 'opacity-55' : ''
          ]"
          @click="agentFilter = agent.id"
        >
          <UIcon
            :name="agentIcon(agent.id)"
            class="size-3.5"
          />
          {{ agent.name }}
        </button>
      </div>

      <div
        v-if="allTags.length"
        class="flex flex-wrap gap-1 items-center"
      >
        <button
          v-for="[tag, count] in allTags"
          :key="tag"
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs transition-colors"
          :class="tagFilter === tag
            ? 'bg-secondary/15 text-secondary font-medium'
            : 'text-muted hover:text-highlighted hover:bg-elevated'"
          @click="tagFilter = tagFilter === tag ? null : tag"
        >
          <span class="opacity-60">#</span>{{ tag }}
          <span class="text-[10px] opacity-60">{{ count }}</span>
        </button>
      </div>
    </div>

    <template v-if="filtered.length">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SkillCard
          v-for="skill in paged"
          :key="skill.id"
          :skill="skill"
          @open="openEditor(skill)"
          @sync="openSync(skill)"
          @delete="deleting = skill"
        />
      </div>
      <ListPager
        v-model:page="page"
        :page-size="pageSize"
        :total="filtered.length"
      />
    </template>

    <div
      v-else
      class="py-24 text-center"
    >
      <div class="mx-auto size-12 rounded-xl border border-default flex items-center justify-center text-muted">
        <UIcon
          :name="skills.length ? 'i-lucide-search-x' : 'i-lucide-library'"
          class="size-6"
        />
      </div>
      <h2 class="font-display text-2xl text-highlighted mt-4">
        {{ skills.length ? 'Nothing matches these filters' : 'No skills on this machine yet' }}
      </h2>
      <p class="text-sm text-muted mt-1 max-w-sm mx-auto">
        {{ skills.length ? 'Clear the filters to see everything again.' : 'Write a skill, or install one from a directory or git repository.' }}
      </p>
      <div class="flex justify-center gap-2 mt-5">
        <UButton
          v-if="skills.length"
          label="Clear filters"
          color="neutral"
          variant="outline"
          @click="clearFilters"
        />
        <template v-else>
          <UButton
            label="New skill"
            icon="i-lucide-plus"
            @click="openEditor()"
          />
          <UButton
            label="Discover skills"
            icon="i-lucide-compass"
            color="neutral"
            variant="outline"
            to="/discover"
          />
        </template>
      </div>
    </div>

    <SkillEditor
      v-model:open="editorOpen"
      :skill="editing"
      @saved="refresh"
    />
    <SkillSyncDialog
      v-model:open="syncOpen"
      :skill="syncing"
    />

    <UModal
      :open="!!deleting"
      title="Remove this skill?"
      :description="`${deleting?.name ?? ''} will be deleted from every agent and from the global store.`"
      @update:open="(v: boolean) => { if (!v) deleting = null }"
    >
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="deleting = null"
          />
          <UButton
            label="Remove everywhere"
            color="error"
            icon="i-lucide-trash-2"
            :loading="deleteBusy"
            @click="confirmDelete"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
