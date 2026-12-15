<script setup lang="ts">
import type { AgentId, InstallInput, SkillDetail, SkillSummary } from '#shared/types'
import type { SkillCatalogEntry } from '~/utils/skill-catalog-types'

const { skills, pending, refresh, getDetail, remove } = useSkills()
const { agents, refresh: refreshAgents } = useAgents()

const tab = ref<'installed' | 'catalog'>('installed')
const catalogQuery = ref('')
const catalog = ref<SkillCatalogEntry[]>([])
const catalogLoading = ref(false)
const catalogLoaded = ref(false)
const catalogFilter = ref<'all' | 'S' | 'A' | 'open'>('all')
const catalogCategory = ref('all')
const catalogPage = ref(1)
const catalogPageSize = 12

const installOpen = ref(false)
const installTarget = ref<SkillCatalogEntry | null>(null)
const manualRef = ref('')
const installTargets = ref<AgentId[]>(['global'])
const installOverwrite = ref(false)
const installing = ref(false)

const filteredCatalog = computed(() => catalog.value
  .filter(e => catalogFilter.value === 'all'
    || (catalogFilter.value === 'open' ? e.license === 'Open Source' : e.quality === catalogFilter.value))
  .filter(e => catalogCategory.value === 'all' || e.category === catalogCategory.value))

const catalogCategories = computed(() => [...new Set(catalog.value.map(e => e.category).filter(Boolean))].sort() as string[])
const pagedCatalog = computed(() => filteredCatalog.value.slice((catalogPage.value - 1) * catalogPageSize, catalogPage.value * catalogPageSize))

watch([catalogQuery, catalogFilter, catalogCategory], () => {
  catalogPage.value = 1
})

async function loadCatalog() {
  catalogLoading.value = true
  try {
    catalog.value = await $fetch<SkillCatalogEntry[]>('/api/skills/catalog/search', { query: { q: catalogQuery.value } })
    catalogLoaded.value = true
  } catch (error) {
    useToast().add({ title: 'Catalog unavailable', description: (error as Error).message, color: 'error' })
  } finally {
    catalogLoading.value = false
  }
}

function openCatalogInstall(entry: SkillCatalogEntry) {
  installTarget.value = entry
  manualRef.value = ''
  installTargets.value = ['global']
  installOverwrite.value = false
  installOpen.value = true
}

function openManualInstall() {
  installTarget.value = null
  manualRef.value = ''
  installTargets.value = ['global']
  installOverwrite.value = false
  installOpen.value = true
}

async function runInstall() {
  const ref = installTarget.value?.ref ?? manualRef.value.trim()
  if (!ref || !installTargets.value.length) return
  installing.value = true
  try {
    const body: InstallInput = { ref, subdir: installTarget.value?.subdir, targets: installTargets.value, overwrite: installOverwrite.value }
    const res = await $fetch<{ installed: string[], agents: AgentId[] }>('/api/sources/install', { method: 'POST', body })
    useToast().add({ title: `Installed ${res.installed.join(', ')}`, description: res.agents.join(', '), color: 'success', icon: 'i-lucide-check' })
    installOpen.value = false
    await refresh()
  } catch (error) {
    useToast().add({ title: 'Install failed', description: (error as Error).message, color: 'error' })
  } finally {
    installing.value = false
  }
}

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

    <div
      class="flex items-center gap-1 pt-5"
      role="tablist"
      aria-label="Skills views"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'installed'"
        class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
        :class="tab === 'installed' ? 'bg-elevated text-highlighted' : 'text-muted hover:text-highlighted'"
        @click="tab = 'installed'"
      >
        Installed
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'catalog'"
        class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
        :class="tab === 'catalog' ? 'bg-elevated text-highlighted' : 'text-muted hover:text-highlighted'"
        @click="tab = 'catalog'; if (!catalogLoaded) loadCatalog()"
      >
        Catalog
      </button>
    </div>

    <div
      v-if="tab === 'catalog'"
      class="flex flex-col gap-4 pt-5"
    >
      <form
        class="flex flex-wrap gap-2"
        @submit.prevent="loadCatalog"
      >
        <UInput
          v-model="catalogQuery"
          icon="i-lucide-search"
          placeholder="Search the agenticskills.io skills directory"
          class="flex-1 min-w-60"
          size="lg"
        />
        <UButton
          type="submit"
          icon="i-lucide-search"
          label="Search"
          size="lg"
          :loading="catalogLoading"
        />
        <UButton
          icon="i-lucide-git-branch"
          label="Install from git"
          color="neutral"
          variant="outline"
          size="lg"
          @click="openManualInstall"
        />
      </form>
      <div class="flex flex-wrap gap-1.5 items-center">
        <button
          v-for="f in [{ label: 'All', value: 'all' }, { label: 'S-rank', value: 'S' }, { label: 'A-rank', value: 'A' }, { label: 'Open source', value: 'open' }]"
          :key="f.value"
          type="button"
          class="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
          :class="catalogFilter === f.value ? 'border-primary/30 bg-primary/10 text-primary' : 'border-default bg-elevated/50 text-toned hover:text-highlighted'"
          @click="catalogFilter = f.value as 'all' | 'S' | 'A' | 'open'"
        >
          {{ f.label }}
        </button>
        <USelect
          v-model="catalogCategory"
          :items="[{ label: 'All categories', value: 'all' }, ...catalogCategories.map(c => ({ label: c, value: c }))]"
          class="w-56"
          size="xs"
        />
        <span class="text-xs text-muted ml-auto">{{ filteredCatalog.length }} of {{ catalog.length }}</span>
      </div>
      <p class="text-xs text-muted -mt-2">
        Catalog data comes from agenticskills.io. Installing clones the skill's git repository into the selected targets; the source is shown before you confirm.
      </p>
      <div
        v-if="catalogLoading && !catalog.length"
        class="py-16 text-center text-sm text-muted"
      >
        Loading catalog…
      </div>
      <template v-else-if="pagedCatalog.length">
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <button
            v-for="entry in pagedCatalog"
            :key="entry.slug"
            type="button"
            class="text-left rounded-xl border border-default bg-elevated/45 p-4 hover:border-accented hover:bg-elevated transition-colors flex flex-col gap-2"
            @click="openCatalogInstall(entry)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="font-medium text-highlighted truncate">
                  {{ entry.name }}
                </p>
                <p class="text-xs text-muted truncate">
                  {{ entry.author || 'Unknown author' }}<span v-if="entry.category">, {{ entry.category }}</span>
                </p>
              </div>
              <span
                v-if="entry.quality"
                class="shrink-0 rounded-full border border-default px-1.5 py-0.5 text-[10px] font-medium text-toned"
              >{{ entry.quality }}-rank</span>
            </div>
            <p class="text-sm text-toned line-clamp-2">
              {{ entry.description }}
            </p>
            <p class="text-xs font-mono text-muted truncate mt-auto">
              {{ entry.repo || entry.slug }}
            </p>
          </button>
        </div>
        <ListPager
          v-model:page="catalogPage"
          :page-size="catalogPageSize"
          :total="filteredCatalog.length"
        />
      </template>
      <div
        v-else
        class="py-16 text-center"
      >
        <p class="text-sm text-muted">
          No catalog entries found. Try another search term.
        </p>
      </div>
    </div>

    <template v-if="tab === 'installed'">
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
            <AgentLogo
              :agent="agent.id"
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
              label="Browse catalog"
              icon="i-lucide-library"
              color="neutral"
              variant="outline"
              @click="tab = 'catalog'; if (!catalogLoaded) loadCatalog()"
            />
          </template>
        </div>
      </div>
    </template>

    <UModal
      v-model:open="installOpen"
      :title="installTarget ? `Install ${installTarget.name}` : 'Install from git'"
      :description="installTarget ? installTarget.ref : 'GitHub URL, owner/repo, owner/repo@skill or agenticskills:slug'"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <UFormField
            v-if="!installTarget"
            label="Repository or reference"
            required
          >
            <UInput
              v-model="manualRef"
              placeholder="anthropics/skills@frontend-design"
              class="w-full font-mono"
            />
          </UFormField>
          <div
            v-else
            class="rounded-lg border border-default bg-default/40 p-3 text-xs"
          >
            <p class="text-muted">
              Source: <span class="font-mono text-toned">{{ installTarget.repo || installTarget.ref }}</span>
            </p>
            <p
              v-if="installTarget.license"
              class="text-muted mt-1"
            >
              License: {{ installTarget.license }}
            </p>
            <UButton
              :to="installTarget.url"
              target="_blank"
              external
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-external-link"
              label="Open on agenticskills.io"
              class="mt-1 -ml-2"
            />
          </div>
          <UFormField
            label="Install into"
            required
          >
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="agent in agents"
                :key="agent.id"
                type="button"
                class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
                :class="installTargets.includes(agent.id)
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-default bg-default/40 text-toned hover:text-highlighted hover:border-accented'"
                @click="installTargets.includes(agent.id) ? installTargets = installTargets.filter(t => t !== agent.id) : installTargets.push(agent.id)"
              >
                <AgentLogo
                  :agent="agent.id"
                  class="size-3.5"
                />
                {{ agent.name }}
              </button>
            </div>
          </UFormField>
          <UCheckbox
            v-model="installOverwrite"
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
            :loading="installing"
            :disabled="!(installTarget || manualRef.trim()) || !installTargets.length"
            @click="runInstall"
          />
        </div>
      </template>
    </UModal>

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
