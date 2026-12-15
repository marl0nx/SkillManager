<script setup lang="ts">
import type { AgentId, InstallInput, SourceSkill } from '#shared/types'

interface SearchGroup {
  source: string
  results: SourceSkill[]
  error?: string
}

const { agents } = useAgents()
const { refresh } = useSkills()
const toast = useToast()

const query = ref('')
const searching = ref(false)
const groups = ref<SearchGroup[]>([])
const searched = ref(false)

// Pagination is per source: each directory has its own result list.
const pageSize = 12
const pages = ref<Record<string, number>>({})

const totalPages = (group: SearchGroup) => Math.max(1, Math.ceil(group.results.length / pageSizeFor(group)))
const pageOf = (group: SearchGroup) => Math.min(totalPages(group), pages.value[group.source] ?? 1)
const pagedResults = (group: SearchGroup) => {
  const page = pageOf(group)
  const size = pageSizeFor(group)
  return group.results.slice((page - 1) * size, page * size)
}
/** AgenticSkills is capped at 40 results on the server, so offer a size that divides evenly. */
const pageSizeFor = (group: SearchGroup) => (group.results.length % pageSize === 0 ? pageSize : 10)
function setPage(source: string, page: number) {
  pages.value = { ...pages.value, [source]: page }
}

const installOpen = ref(false)
const selected = ref<SourceSkill | null>(null)
const manualRef = ref('')
const targets = ref<AgentId[]>(['global'])
const overwrite = ref(false)
const installing = ref(false)
const resolving = ref(false)

async function search() {
  if (!query.value.trim()) return
  searching.value = true
  searched.value = true
  pages.value = {}
  try {
    groups.value = await $fetch<SearchGroup[]>('/api/sources/search', { query: { q: query.value } })
  } catch (error) {
    toast.add({ title: 'Search failed', description: (error as Error).message, color: 'error' })
  } finally {
    searching.value = false
  }
}

async function pick(skill: SourceSkill) {
  selected.value = skill
  manualRef.value = ''
  installOpen.value = true
  if (skill.source === 'agenticskills') {
    resolving.value = true
    try {
      const slug = skill.url?.split('/').pop() ?? ''
      selected.value = await $fetch<SourceSkill>('/api/sources/resolve', { query: { slug } })
    } catch (error) {
      toast.add({ title: 'Could not resolve skill source', description: (error as Error).message, color: 'error' })
    } finally {
      resolving.value = false
    }
  }
}

function openManual() {
  selected.value = null
  manualRef.value = ''
  installOpen.value = true
}

async function install() {
  const ref = selected.value?.ref ?? manualRef.value.trim()
  if (!ref || !targets.value.length) return
  installing.value = true
  try {
    const body: InstallInput = { ref, subdir: selected.value?.subdir, targets: targets.value, overwrite: overwrite.value }
    const res = await $fetch<{ installed: string[], agents: AgentId[] }>('/api/sources/install', { method: 'POST', body })
    toast.add({ title: `Installed ${res.installed.join(', ')}`, description: res.agents.join(', '), color: 'success', icon: 'i-lucide-check' })
    installOpen.value = false
    await refresh()
  } catch (error) {
    toast.add({ title: 'Install failed', description: (error as Error).message, color: 'error' })
  } finally {
    installing.value = false
  }
}

const sourceLabel: Record<string, string> = {
  'skills.sh': 'skills.sh',
  'agenticskills': 'agenticskills.io'
}
</script>

<template>
  <div class="p-5 md:p-8 max-w-6xl mx-auto">
    <header class="mb-6 pb-5 border-b border-default">
      <h1 class="font-display text-4xl md:text-[2.75rem] font-semibold text-highlighted">
        Discover
      </h1>
      <p class="text-sm text-muted mt-2 max-w-xl">
        Search skills.sh and agenticskills.io, or install straight from a git repository.
      </p>
    </header>

    <form
      class="flex flex-wrap gap-2 mb-8"
      @submit.prevent="search"
    >
      <UInput
        v-model="query"
        icon="i-lucide-search"
        placeholder="Search e.g. react, design, pdf…"
        class="flex-1 min-w-60"
        size="lg"
        autofocus
      />
      <UButton
        type="submit"
        icon="i-lucide-search"
        label="Search"
        size="lg"
        :loading="searching"
      />
      <UButton
        icon="i-lucide-git-branch"
        label="Install from git"
        color="neutral"
        variant="outline"
        size="lg"
        @click="openManual"
      />
    </form>

    <div
      v-if="searched && !searching"
      class="flex flex-col gap-8"
    >
      <section
        v-for="group in groups"
        :key="group.source"
      >
        <div class="flex items-center gap-2 mb-3">
          <h2 class="text-sm font-semibold text-highlighted">
            {{ sourceLabel[group.source] ?? group.source }}
          </h2>
          <UBadge
            color="neutral"
            variant="subtle"
            size="sm"
          >
            {{ group.results.length }}
          </UBadge>
        </div>
        <UAlert
          v-if="group.error"
          color="warning"
          variant="subtle"
          :title="`Could not reach ${group.source}`"
          :description="group.error"
        />
        <div
          v-else
          class="grid gap-3 sm:grid-cols-2"
        >
          <button
            v-for="skill in pagedResults(group)"
            :key="skill.ref"
            class="text-left rounded-xl border border-default bg-elevated/45 p-4 hover:border-accented hover:bg-elevated transition-colors flex flex-col gap-2"
            @click="pick(skill)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="font-medium text-highlighted truncate">
                  {{ skill.name }}
                </p>
                <p class="text-xs text-muted">
                  {{ skill.author || 'Unknown author' }}<span v-if="skill.category"> · {{ skill.category }}</span>
                </p>
              </div>
              <UBadge
                v-if="skill.stars"
                color="neutral"
                variant="subtle"
                size="sm"
                icon="i-lucide-star"
              >
                {{ skill.stars }}
              </UBadge>
            </div>
            <p class="text-sm text-toned line-clamp-2">
              {{ skill.description }}
            </p>
            <p class="text-xs font-mono text-muted truncate">
              {{ skill.repo || skill.ref }}
            </p>
          </button>
        </div>
        <ListPager
          v-if="!group.error && totalPages(group) > 1"
          :page="pageOf(group)"
          :page-size="pageSizeFor(group)"
          :total="group.results.length"
          @update:page="(page: number) => setPage(group.source, page)"
        />
      </section>
      <UEmpty
        v-if="groups.every(g => !g.results.length) && !groups.some(g => g.error)"
        icon="i-lucide-search-x"
        title="No results"
        description="Try another keyword, or install from a git URL."
        variant="naked"
      />
    </div>

    <UModal
      v-model:open="installOpen"
      :title="selected ? `Install ${selected.name}` : 'Install from git'"
      :description="selected?.ref ?? 'GitHub URL, owner/repo, owner/repo@skill or agenticskills:slug'"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <UFormField
            v-if="!selected"
            label="Repository or reference"
            required
          >
            <UInput
              v-model="manualRef"
              placeholder="anthropics/skills@frontend-design"
              class="w-full font-mono"
            />
          </UFormField>
          <UFormField
            label="Install into"
            required
          >
            <div class="flex flex-wrap gap-2">
              <UButton
                v-for="agent in agents"
                :key="agent.id"
                size="xs"
                :color="targets.includes(agent.id) ? 'primary' : 'neutral'"
                :variant="targets.includes(agent.id) ? 'solid' : 'outline'"
                :label="agent.name"
                @click="targets.includes(agent.id) ? targets = targets.filter(t => t !== agent.id) : targets.push(agent.id)"
              />
            </div>
          </UFormField>
          <UCheckbox
            v-model="overwrite"
            label="Overwrite existing skill with the same id"
          />
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="installOpen = false"
          />
          <UButton
            label="Install"
            icon="i-lucide-download"
            :loading="installing || resolving"
            :disabled="resolving || !(selected || manualRef.trim()) || !targets.length"
            @click="install"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
