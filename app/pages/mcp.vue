<script setup lang="ts">
import type { AgentId, McpInput, McpServer, McpServerSummary } from '#shared/types'
import type { McpCatalogDetail, McpCatalogEntry } from '~/utils/mcp-catalog-types'
import { agentIcon } from '~/utils/agent-icons'

const { servers, pending, refresh, getServer, save, remove, sync, toggle } = useMcp()
const { agents } = useAgents()
const toast = useToast()

const tab = ref<'installed' | 'catalog'>('installed')
const runtime = useMcpRuntime()
const catalogQuery = ref('')
const catalogFilter = ref<'all' | 'official' | 'verified'>('all')
const catalogCategory = ref('all')
const health = ref<Record<string, { ok: boolean, text: string }>>({})
const busy = ref<string | null>(null)
const preflight = ref<{ ok: boolean, message: string, pinnedArgs?: string[] } | null>(null)
const preflighting = ref(false)
const envSecrets = ref(false)
const catalog = ref<McpCatalogEntry[]>([])
const catalogLoading = ref(false)
const catalogLoaded = ref(false)
const detail = ref<McpCatalogDetail | null>(null)
const detailLoading = ref(false)

const catalogPage = ref(1)
const catalogPageSize = 12

const filteredCatalog = computed(() => {
  return catalog.value
    .filter(e => catalogFilter.value === 'all' || (catalogFilter.value === 'official' ? e.official : e.verified))
    .filter(e => catalogCategory.value === 'all' || e.category === catalogCategory.value)
})
const pagedCatalog = computed(() => filteredCatalog.value.slice((catalogPage.value - 1) * catalogPageSize, catalogPage.value * catalogPageSize))

watch([catalogQuery, catalogFilter, catalogCategory], () => {
  catalogPage.value = 1
})

const catalogCategories = computed(() => [...new Set(catalog.value.map(e => e.category).filter(Boolean))].sort() as string[])

async function loadCatalog() {
  catalogLoading.value = true
  try {
    catalog.value = await runtime.searchCatalog(catalogQuery.value)
    catalogPage.value = 1
    catalogLoaded.value = true
  } catch (error) {
    toast.add({ title: 'Catalog unavailable', description: (error as Error).message, color: 'error' })
  } finally {
    catalogLoading.value = false
  }
}

async function openCatalogEntry(entry: McpCatalogEntry) {
  detail.value = { ...entry }
  detailLoading.value = true
  try {
    detail.value = await runtime.catalogDetail(entry.slug)
  } catch {
    // keep the card data when the detail page cannot be loaded
  } finally {
    detailLoading.value = false
  }
}

async function runPreflight() {
  if (!form.command.trim()) return
  preflighting.value = true
  preflight.value = null
  try {
    preflight.value = await runtime.preflight({ transport: form.transport, command: form.command.trim(), args: form.argsText.split(/\s+/).filter(Boolean) })
  } catch (error) {
    preflight.value = { ok: false, message: (error as Error).message }
  } finally {
    preflighting.value = false
  }
}

function applyPinned() {
  if (preflight.value?.pinnedArgs) form.argsText = preflight.value.pinnedArgs.join(' ')
}

async function runHealth(agent: AgentId, name: string) {
  busy.value = `${agent}/${name}`
  try {
    const server = await getServer(agent, name)
    const res = await runtime.health({ transport: server.transport, command: server.command, args: server.args, env: server.env })
    health.value = { ...health.value, [`${agent}/${name}`]: { ok: res.ok, text: res.ok ? `${res.serverInfo?.name ?? 'server'} ${res.serverInfo?.version ?? ''} · ${res.durationMs} ms` : (res.error ?? 'failed') } }
  } catch (error) {
    health.value = { ...health.value, [`${agent}/${name}`]: { ok: false, text: (error as Error).message } }
  } finally {
    busy.value = null
  }
}

async function installAndSave() {
  if (!canSave.value) return
  const args = form.argsText.split(/\s+/).filter(Boolean)
  if (form.transport === 'stdio') {
    const check = await runtime.preflight({ transport: form.transport, command: form.command.trim(), args })
    if (!check.ok) {
      toast.add({ title: 'Install failed', description: check.message, color: 'error' })
      return
    }
    busy.value = 'install'
    try {
      const res = await runtime.install({ transport: form.transport, command: form.command.trim(), args })
      if (!res.ok) {
        toast.add({ title: 'Install failed', description: res.output.slice(-300), color: 'error' })
        return
      }
    } finally {
      busy.value = null
    }
  }
  await onSave()
}

function useCatalogSuggestion() {
  const entry = detail.value
  if (!entry) return
  const suggested = entry.suggested
  editing.value = null
  form.name = suggested?.name ?? entry.slug
  form.transport = suggested?.transport ?? 'stdio'
  form.command = suggested?.command ?? ''
  form.argsText = (suggested?.args ?? []).join(' ')
  form.url = suggested?.url ?? ''
  form.envText = ''
  form.targets = []
  detail.value = null
  editorOpen.value = true
}

const query = ref('')
const agentFilter = ref<AgentId | 'all'>('all')
const transportFilter = ref<'all' | McpServer['transport']>('all')

const mcpAgents = computed(() => agents.value.filter(a => a.id !== 'global'))

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return servers.value
    .filter(s => agentFilter.value === 'all' || s.installedIn.includes(agentFilter.value))
    .filter(s => transportFilter.value === 'all' || s.transport === transportFilter.value)
    .filter(s => !q || `${s.name} ${s.command ?? ''} ${s.url ?? ''} ${(s.args ?? []).join(' ')}`.toLowerCase().includes(q))
})

const stats = computed(() => ({
  total: servers.value.length,
  disabled: servers.value.filter(s => s.disabledIn.length).length,
  conflicts: servers.value.filter(s => s.conflictsIn.length).length
}))

onMounted(refresh)

// Editor state
const editorOpen = ref(false)
const editing = ref<{ agent: AgentId, name: string } | null>(null)
const saving = ref(false)
const form = reactive({
  name: '',
  transport: 'stdio' as McpServer['transport'],
  command: '',
  argsText: '',
  url: '',
  envText: '',
  targets: [] as AgentId[]
})

function openEditor(server?: McpServerSummary) {
  if (server) {
    editing.value = { agent: server.installedIn[0]!, name: server.name }
    form.name = server.name
    form.transport = server.transport
    form.command = server.command ?? ''
    form.argsText = (server.args ?? []).join(' ')
    form.url = server.url ?? ''
    form.envText = ''
    form.targets = [...server.installedIn]
    // Env is only available on a single-agent detail; load from the first copy.
    getServer(server.installedIn[0]!, server.name).then((detail) => {
      form.envText = Object.entries(detail.env ?? {}).map(([k, v]) => `${k}=${v}`).join('\n')
    }).catch(() => {})
  } else {
    editing.value = null
    form.name = ''
    form.transport = 'stdio'
    form.command = ''
    form.argsText = ''
    form.url = ''
    form.envText = ''
    form.targets = []
  }
  preflight.value = null
  editorOpen.value = true
}

function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const idx = line.indexOf('=')
    if (idx > 0) out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return out
}

const canSave = computed(() => form.name.trim() && form.targets.length && (form.transport === 'stdio' ? form.command.trim() : form.url.trim()))

async function onSave() {
  if (!canSave.value) return
  saving.value = true
  try {
    const input: McpInput = {
      name: form.name.trim(),
      transport: form.transport,
      command: form.transport === 'stdio' ? form.command.trim() : undefined,
      args: form.transport === 'stdio' ? form.argsText.split(/\s+/).filter(Boolean) : undefined,
      url: form.transport === 'stdio' ? undefined : form.url.trim(),
      env: parseEnv(form.envText),
      targets: form.targets
    }
    await save(input, editing.value ?? undefined)
    editorOpen.value = false
  } catch (error) {
    toast.add({ title: 'Could not save server', description: (error as Error).message, color: 'error' })
  } finally {
    saving.value = false
  }
}

// Sync dialog
const syncOpen = ref(false)
const syncTarget = ref<McpServerSummary | null>(null)
const syncFrom = ref<AgentId>('claude')
const syncTargets = ref<AgentId[]>([])

function openSync(server: McpServerSummary) {
  syncTarget.value = server
  syncFrom.value = server.installedIn[0]!
  syncTargets.value = mcpAgents.value.map(a => a.id).filter(id => !server.installedIn.includes(id))
  syncOpen.value = true
}

async function runSync() {
  if (!syncTarget.value || !syncTargets.value.length) return
  try {
    await sync(syncTarget.value.name, syncFrom.value, syncTargets.value)
    syncOpen.value = false
  } catch (error) {
    toast.add({ title: 'Sync failed', description: (error as Error).message, color: 'error' })
  }
}

// Delete dialog
const deleting = ref<McpServerSummary | null>(null)
const deleteBusy = ref(false)
const deleteScope = ref<'one' | 'all'>('all')

async function confirmDelete() {
  if (!deleting.value) return
  deleteBusy.value = true
  try {
    const agent = deleting.value.installedIn[0]!
    await remove(agent, deleting.value.name, deleteScope.value === 'all')
    deleting.value = null
  } finally {
    deleteBusy.value = false
  }
}

async function onToggle(server: McpServerSummary, agent: AgentId) {
  try {
    await toggle(agent, server.name, !server.disabledIn.includes(agent))
  } catch (error) {
    toast.add({ title: 'Toggle failed', description: (error as Error).message, color: 'error' })
  }
}
</script>

<template>
  <div class="px-5 md:px-10 py-7 md:py-10 max-w-7xl mx-auto">
    <header class="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-default">
      <div class="min-w-0">
        <h1 class="font-display text-4xl md:text-[2.75rem] font-semibold text-highlighted">
          MCP servers
        </h1>
        <p class="text-sm text-muted mt-2 max-w-xl">
          {{ stats.total }} servers across {{ mcpAgents.length }} agent configs. Entries are edited in place; nothing is executed here.
          <span
            v-if="stats.conflicts"
            class="text-warning-600 dark:text-warning-400"
          >{{ stats.conflicts }} differ between agents.</span>
        </p>
      </div>
      <div class="flex gap-2 shrink-0">
        <UButton
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="outline"
          :loading="pending"
          label="Rescan"
          @click="refresh"
        />
        <UButton
          icon="i-lucide-plus"
          label="New server"
          @click="openEditor()"
        />
      </div>
    </header>

    <div
      class="flex items-center gap-1 pt-5"
      role="tablist"
      aria-label="MCP views"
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
      class="flex flex-col gap-5 pt-5"
    >
      <form
        class="flex flex-wrap gap-2"
        @submit.prevent="loadCatalog"
      >
        <UInput
          v-model="catalogQuery"
          icon="i-lucide-search"
          placeholder="Search the agenticskills.io MCP directory"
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
      </form>
      <div class="flex flex-wrap gap-1.5 items-center -mt-2">
        <button
          v-for="f in [{ label: 'All', value: 'all' }, { label: 'Official', value: 'official' }, { label: 'Verified', value: 'verified' }]"
          :key="f.value"
          type="button"
          class="rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
          :class="catalogFilter === f.value ? 'border-primary/30 bg-primary/10 text-primary' : 'border-default bg-elevated/50 text-toned hover:text-highlighted'"
          @click="catalogFilter = f.value as 'all' | 'official' | 'verified'"
        >
          {{ f.label }}
        </button>
        <USelect
          v-model="catalogCategory"
          :items="[{ label: 'All categories', value: 'all' }, ...catalogCategories.map(c => ({ label: c, value: c }))]"
          class="w-52"
          size="xs"
        />
        <span class="text-xs text-muted ml-auto">{{ filteredCatalog.length }} of {{ catalog.length }}</span>
      </div>
      <p class="text-xs text-muted -mt-2">
        Catalog data comes from agenticskills.io. Entries are only added to configs after you review and save them; nothing is installed or executed.
      </p>
      <div
        v-if="catalogLoading && !catalog.length"
        class="py-16 text-center text-sm text-muted"
      >
        Loading catalog…
      </div>
      <template v-else-if="pagedCatalog.length">
        <div
          class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          <button
            v-for="entry in pagedCatalog"
            :key="entry.slug"
            type="button"
            class="text-left rounded-xl border border-default bg-elevated/45 p-4 hover:border-accented hover:bg-elevated transition-colors flex flex-col gap-2"
            @click="openCatalogEntry(entry)"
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
                v-if="entry.official || entry.verified"
                class="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
              >
                {{ entry.official ? 'Official' : 'Verified' }}
              </span>
            </div>
            <p class="text-sm text-toned line-clamp-2">
              {{ entry.description }}
            </p>
            <div class="flex flex-wrap gap-1 mt-auto">
              <span
                v-for="tag in entry.tags.slice(0, 4)"
                :key="tag"
                class="rounded-full border border-default px-1.5 py-0.5 text-[10px] text-muted"
              >{{ tag }}</span>
            </div>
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

    <div
      v-if="tab === 'installed'"
      class="flex flex-col gap-3 py-5"
    >
      <div class="flex flex-wrap gap-2 items-center">
        <UInput
          v-model="query"
          icon="i-lucide-search"
          placeholder="Search servers, commands, URLs"
          class="w-full sm:w-96"
          size="lg"
        />
        <USelect
          v-model="transportFilter"
          :items="[{ label: 'All transports', value: 'all' }, { label: 'stdio', value: 'stdio' }, { label: 'http', value: 'http' }, { label: 'sse', value: 'sse' }]"
          class="w-48"
          size="lg"
        />
      </div>
      <div class="flex flex-wrap gap-1.5 items-center">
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
          v-for="agent in mcpAgents"
          :key="agent.id"
          type="button"
          class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
          :class="agentFilter === agent.id
            ? 'border-primary/30 bg-primary/10 text-primary'
            : 'border-default bg-elevated/50 text-toned hover:text-highlighted hover:border-accented'"
          @click="agentFilter = agent.id"
        >
          <UIcon
            :name="agentIcon(agent.id)"
            class="size-3.5"
          />
          {{ agent.name }}
        </button>
      </div>
    </div>

    <template v-if="filtered.length">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article
          v-for="server in filtered"
          :key="server.name"
          class="group relative flex flex-col rounded-xl border border-default bg-elevated/45 hover:border-accented hover:bg-elevated transition-colors cursor-pointer"
          @click="openEditor(server)"
        >
          <div class="flex items-start justify-between gap-2 px-4 pt-4">
            <div class="min-w-0">
              <h3 class="font-medium text-highlighted truncate">
                {{ server.name }}
              </h3>
              <p class="text-xs font-mono text-dimmed truncate mt-0.5">
                {{ server.transport === 'stdio' ? `${server.command ?? ''} ${(server.args ?? []).join(' ')}` : server.url }}
              </p>
            </div>
            <UDropdownMenu
              :items="[
                [{ label: 'Edit server', icon: 'i-lucide-pencil', onSelect: () => openEditor(server) }],
                [{ label: 'Sync to another agent', icon: 'i-lucide-arrow-right-left', onSelect: () => openSync(server) }],
                [{ label: 'Remove', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { deleteScope = 'all'; deleting = server } }]
              ]"
            >
              <UButton
                icon="i-lucide-ellipsis"
                color="neutral"
                variant="ghost"
                size="xs"
                square
                aria-label="Server actions"
                @click.stop
              />
            </UDropdownMenu>
          </div>

          <div class="px-4 mt-3 flex flex-wrap gap-1">
            <button
              v-for="agent in server.installedIn"
              :key="agent"
              type="button"
              class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none font-medium transition-colors"
              :class="server.disabledIn.includes(agent)
                ? 'border-default bg-elevated/40 text-dimmed line-through'
                : 'border-primary/30 bg-primary/10 text-primary'"
              :title="server.noFlagIn.includes(agent) ? `${agent}: no disable flag` : (server.disabledIn.includes(agent) ? 'Click to enable' : 'Click to disable')"
              @click.stop="onToggle(server, agent)"
            >
              <UIcon
                :name="agentIcon(agent)"
                class="size-3"
              />
              {{ agents.find(a => a.id === agent)?.name ?? agent }}
            </button>
            <span
              v-if="server.conflictsIn.length"
              class="inline-flex items-center gap-1 rounded-full border border-warning-400/40 bg-warning-400/10 px-1.5 py-0.5 text-[11px] leading-none font-medium text-warning-600 dark:text-warning-300"
            >
              <UIcon
                name="i-lucide-triangle-alert"
                class="size-3"
              />
              {{ server.conflictsIn.length }} differ
            </span>
          </div>

          <footer class="mt-4 px-4 py-2.5 border-t border-default/70 flex items-center gap-3 text-[11px] text-muted">
            <span class="flex items-center gap-1"><UIcon
              name="i-lucide-cable"
              class="size-3"
            />{{ server.transport }}</span>
            <span class="flex items-center gap-1"><UIcon
              name="i-lucide-plug"
              class="size-3"
            />{{ server.installedIn.length }} agent{{ server.installedIn.length === 1 ? '' : 's' }}</span>
            <button
              v-if="server.transport === 'stdio'"
              type="button"
              class="ml-auto inline-flex items-center gap-1 text-muted hover:text-highlighted disabled:opacity-50"
              :disabled="busy === `${server.installedIn[0]}/${server.name}`"
              :title="health[`${server.installedIn[0]}/${server.name}`]?.text ?? 'Run MCP health check'"
              @click.stop="runHealth(server.installedIn[0]!, server.name)"
            >
              <UIcon
                name="i-lucide-heart-pulse"
                class="size-3"
                :class="health[`${server.installedIn[0]}/${server.name}`]?.ok === false ? 'text-error' : health[`${server.installedIn[0]}/${server.name}`]?.ok ? 'text-success' : ''"
              />
              {{ busy === `${server.installedIn[0]}/${server.name}` ? 'Checking…' : health[`${server.installedIn[0]}/${server.name}`] ? (health[`${server.installedIn[0]}/${server.name}`]?.ok ? 'Healthy' : 'Unhealthy') : 'Health' }}
            </button>
          </footer>
        </article>
      </div>
    </template>

    <div
      v-else
      class="py-24 text-center"
    >
      <div class="mx-auto size-12 rounded-xl border border-default flex items-center justify-center text-muted">
        <UIcon
          name="i-lucide-plug"
          class="size-6"
        />
      </div>
      <h2 class="font-display text-2xl text-highlighted mt-4">
        {{ servers.length ? 'Nothing matches these filters' : 'No MCP servers configured yet' }}
      </h2>
      <p class="text-sm text-muted mt-1 max-w-sm mx-auto">
        {{ servers.length ? 'Clear the filters to see everything again.' : 'Add a stdio command or a remote URL and pick the agents that should receive it.' }}
      </p>
      <div class="flex justify-center gap-2 mt-5">
        <UButton
          v-if="servers.length"
          label="Clear filters"
          color="neutral"
          variant="outline"
          @click="query = ''; agentFilter = 'all'; transportFilter = 'all'"
        />
        <UButton
          v-else
          label="New server"
          icon="i-lucide-plus"
          @click="openEditor()"
        />
      </div>
    </div>

    <!-- Catalog detail -->
    <UModal
      :open="!!detail"
      :title="detail?.name"
      :description="detail?.author ? `by ${detail.author}` : undefined"
      @update:open="(v: boolean) => { if (!v) detail = null }"
    >
      <template #body>
        <div
          v-if="detail"
          class="flex flex-col gap-4"
        >
          <p class="text-sm text-toned">
            {{ detail.description }}
          </p>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="tag in detail.tags"
              :key="tag"
              class="rounded-full border border-default px-1.5 py-0.5 text-[10px] text-muted"
            >{{ tag }}</span>
          </div>
          <div
            v-if="detailLoading"
            class="text-xs text-muted"
          >
            Loading setup details…
          </div>
          <div
            v-else-if="detail.suggested"
            class="rounded-lg border border-default bg-default/40 p-3"
          >
            <p class="text-xs font-medium text-highlighted mb-1">
              Suggested config
            </p>
            <p class="text-xs font-mono text-muted break-all">
              {{ detail.suggested.transport === 'stdio' ? `${detail.suggested.command ?? ''} ${(detail.suggested.args ?? []).join(' ')}` : detail.suggested.url }}
            </p>
          </div>
          <div
            v-else-if="detail.snippet"
            class="rounded-lg border border-default bg-default/40 p-3"
          >
            <p class="text-xs font-medium text-highlighted mb-1">
              Setup snippet
            </p>
            <pre class="text-xs font-mono text-muted whitespace-pre-wrap break-all">{{ detail.snippet }}</pre>
          </div>
          <p
            v-else
            class="text-xs text-muted"
          >
            No setup snippet found on the directory page. Use the directory link to read the server's own docs, then add it with "New server".
          </p>
          <UButton
            :to="detail.url"
            target="_blank"
            external
            icon="i-lucide-external-link"
            color="neutral"
            variant="outline"
            label="Open on agenticskills.io"
          />
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Close"
            color="neutral"
            variant="ghost"
            @click="detail = null"
          />
          <UButton
            label="Add to configs"
            icon="i-lucide-plus"
            :disabled="!detail?.suggested"
            @click="useCatalogSuggestion"
          />
        </div>
      </template>
    </UModal>

    <USlideover
      v-model:open="editorOpen"
      :title="editing ? `Edit ${editing.name}` : 'New MCP server'"
      :ui="{ content: 'max-w-2xl' }"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <UFormField
            label="Name"
            required
          >
            <UInput
              v-model="form.name"
              placeholder="context7"
              class="w-full"
              :disabled="!!editing"
            />
          </UFormField>
          <UFormField
            label="Transport"
            required
          >
            <USelect
              v-model="form.transport"
              :items="[{ label: 'stdio (local command)', value: 'stdio' }, { label: 'http', value: 'http' }, { label: 'sse', value: 'sse' }]"
              class="w-full"
            />
          </UFormField>
          <template v-if="form.transport === 'stdio'">
            <UFormField
              label="Command"
              required
            >
              <UInput
                v-model="form.command"
                placeholder="npx"
                class="w-full font-mono"
              />
            </UFormField>
            <UFormField
              label="Arguments"
              hint="Space separated; arguments containing spaces are not supported yet"
            >
              <UInput
                v-model="form.argsText"
                placeholder="-y @upstash/context7-mcp"
                class="w-full font-mono"
              />
            </UFormField>
          </template>
          <UFormField
            v-else
            label="URL"
            required
          >
            <UInput
              v-model="form.url"
              placeholder="https://example.com/mcp"
              class="w-full font-mono"
            />
          </UFormField>
          <UFormField
            label="Environment"
            hint="One KEY=value per line. Values are written to the agent config in plain text."
          >
            <div class="relative">
              <UTextarea
                v-model="form.envText"
                :rows="3"
                :class="['w-full font-mono text-xs', envSecrets ? '[-webkit-text-security:disc]' : '']"
                placeholder="API_KEY=..."
              />
              <UButton
                class="absolute top-1.5 right-1.5"
                size="xs"
                color="neutral"
                variant="ghost"
                square
                :icon="envSecrets ? 'i-lucide-eye' : 'i-lucide-eye-off'"
                :aria-label="envSecrets ? 'Show environment values' : 'Hide environment values'"
                @click="envSecrets = !envSecrets"
              />
            </div>
          </UFormField>
          <div
            v-if="form.transport === 'stdio'"
            class="rounded-lg border border-default bg-default/40 p-3 flex flex-col gap-2"
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs font-medium text-highlighted">
                Local checks
              </p>
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-stethoscope"
                label="Check command"
                :loading="preflighting"
                :disabled="!form.command.trim()"
                @click="runPreflight"
              />
            </div>
            <p
              v-if="preflight"
              class="text-xs"
              :class="preflight.ok ? 'text-muted' : 'text-error'"
            >
              {{ preflight.message }}
            </p>
            <div
              v-if="preflight?.pinnedArgs"
              class="flex items-center justify-between gap-2"
            >
              <p class="text-xs text-muted">
                Pin version: <code class="font-mono">{{ preflight.pinnedArgs.join(' ') }}</code>
              </p>
              <UButton
                size="xs"
                label="Use pinned"
                color="neutral"
                variant="ghost"
                @click="applyPinned"
              />
            </div>
            <p class="text-[11px] text-muted">
              Install downloads the package (npm/pip) and does not run the server. A health check runs one MCP initialize handshake.
            </p>
          </div>
          <UFormField
            label="Agents"
            required
          >
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="agent in mcpAgents"
                :key="agent.id"
                type="button"
                class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
                :class="form.targets.includes(agent.id)
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-default bg-default/40 text-toned hover:text-highlighted hover:border-accented'"
                @click="form.targets.includes(agent.id) ? form.targets = form.targets.filter(t => t !== agent.id) : form.targets.push(agent.id)"
              >
                <UIcon
                  :name="agentIcon(agent.id)"
                  class="size-3.5"
                />
                {{ agent.name }}
              </button>
            </div>
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="editorOpen = false"
          />
          <UButton
            label="Save server"
            icon="i-lucide-check"
            :loading="saving"
            :disabled="!canSave"
            @click="onSave"
          />
          <UButton
            v-if="form.transport === 'stdio'"
            label="Install & save"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            :loading="busy === 'install'"
            :disabled="!canSave"
            @click="installAndSave"
          />
        </div>
      </template>
    </USlideover>

    <!-- Sync -->
    <UModal
      v-model:open="syncOpen"
      :title="`Sync ${syncTarget?.name ?? ''}`"
      description="Copy this server entry to other agents"
    >
      <template #body>
        <div class="flex flex-col gap-4">
          <UFormField label="Source">
            <USelect
              v-model="syncFrom"
              :items="(syncTarget?.installedIn ?? []).map(id => ({ label: agents.find(a => a.id === id)?.name ?? id, value: id }))"
              class="w-full"
            />
          </UFormField>
          <UFormField
            label="Targets"
            required
          >
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="agent in mcpAgents"
                :key="agent.id"
                type="button"
                class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
                :class="syncTargets.includes(agent.id)
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-default bg-default/40 text-toned hover:text-highlighted hover:border-accented'"
                @click="syncTargets.includes(agent.id) ? syncTargets = syncTargets.filter(t => t !== agent.id) : syncTargets.push(agent.id)"
              >
                <UIcon
                  :name="agentIcon(agent.id)"
                  class="size-3.5"
                />
                {{ agent.name }}
              </button>
            </div>
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="syncOpen = false"
          />
          <UButton
            label="Sync"
            icon="i-lucide-arrow-right-left"
            :disabled="!syncTargets.length"
            @click="runSync"
          />
        </div>
      </template>
    </UModal>

    <!-- Delete -->
    <UModal
      :open="!!deleting"
      title="Remove server?"
      :description="`${deleting?.name ?? ''} will be removed from the selected agent configs.`"
      @update:open="(v: boolean) => { if (!v) deleting = null }"
    >
      <template #body>
        <URadioGroup
          v-model="deleteScope"
          :items="[{ label: 'From every agent', value: 'all' }, { label: `Only from ${deleting?.installedIn[0] ?? ''}`, value: 'one' }]"
        />
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="deleting = null"
          />
          <UButton
            label="Remove"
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
