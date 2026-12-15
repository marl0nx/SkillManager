<script setup lang="ts">
import type { AgentId } from '#shared/types'
import { agentIcon } from '~/utils/agent-icons'

const { agents } = useAgents()
const { skills, refresh } = useSkills()
const toast = useToast()

const exportIds = ref<string[]>([])
const importing = ref(false)
const importTargets = ref<AgentId[]>(['global'])
const overwrite = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const exportUrl = computed(() => {
  const ids = exportIds.value.length ? `&ids=${exportIds.value.join(',')}` : ''
  return `/api/export?format=zip${ids}`
})

function toggleTarget(id: AgentId) {
  importTargets.value = importTargets.value.includes(id)
    ? importTargets.value.filter(t => t !== id)
    : [...importTargets.value, id]
}

function triggerImport() {
  fileInput.value?.click()
}

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  importing.value = true
  try {
    const targets = importTargets.value.join(',')
    if (file.name.endsWith('.json')) {
      const bundle = JSON.parse(await file.text())
      const res = await $fetch<{ imported: string[] }>('/api/import', {
        method: 'POST',
        body: { bundle, targets: importTargets.value, overwrite: overwrite.value }
      })
      toast.add({ title: `Imported ${res.imported.length} skills`, description: res.imported.join(', '), color: 'success' })
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const res = await $fetch<{ imported: string[] }>(`/api/import?targets=${targets}&overwrite=${overwrite.value}`, {
        method: 'POST',
        headers: { 'content-type': 'application/zip' },
        body: bytes
      })
      toast.add({ title: `Imported ${res.imported.length} skills`, description: res.imported.join(', '), color: 'success' })
    }
    await refresh()
  } catch (error) {
    toast.add({ title: 'Import failed', description: (error as Error).message, color: 'error' })
  } finally {
    importing.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}
</script>

<template>
  <div class="px-5 md:px-10 py-7 md:py-10 max-w-4xl mx-auto flex flex-col gap-8">
    <header class="pb-5 border-b border-default">
      <h1 class="font-display text-4xl md:text-[2.75rem] font-semibold text-highlighted">
        Import / Export
      </h1>
      <p class="text-sm text-muted mt-2 max-w-xl">
        Move skills between machines as a zip archive or a JSON bundle.
      </p>
    </header>

    <section class="rounded-xl border border-default bg-elevated/45 p-5">
      <h2 class="flex items-center gap-2 font-medium text-highlighted">
        <UIcon
          name="i-lucide-download"
          class="size-4 text-primary"
        /> Export
      </h2>
      <p class="text-sm text-muted mt-2 mb-4">
        Leave everything unselected to export all global skills. Each skill keeps its extra files.
      </p>
      <USelectMenu
        v-model="exportIds"
        :items="skills.map(s => ({ label: s.name, value: s.id }))"
        multiple
        value-key="value"
        placeholder="All global skills"
        class="w-full mb-4"
      />
      <div class="flex flex-wrap gap-2">
        <UButton
          :to="exportUrl"
          external
          icon="i-lucide-file-archive"
          label="Download .zip"
        />
        <UButton
          :to="exportUrl.replace('format=zip', 'format=json')"
          external
          icon="i-lucide-braces"
          color="neutral"
          variant="outline"
          label="Download .json"
        />
      </div>
    </section>

    <section class="rounded-xl border border-default bg-elevated/45 p-5">
      <h2 class="flex items-center gap-2 font-medium text-highlighted">
        <UIcon
          name="i-lucide-upload"
          class="size-4 text-primary"
        /> Import
      </h2>
      <p class="text-sm text-muted mt-2 mb-4">
        Accepts a .zip or .json exported here, or any zip with one folder per skill containing a SKILL.md.
      </p>
      <UFormField
        label="Import into"
        class="mb-4"
      >
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="agent in agents"
            :key="agent.id"
            type="button"
            class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
            :class="importTargets.includes(agent.id)
              ? 'border-primary/30 bg-primary/10 text-primary'
              : 'border-default bg-default/40 text-toned hover:text-highlighted hover:border-accented'"
            @click="toggleTarget(agent.id)"
          >
            <UIcon
              :name="agentIcon(agent.id)"
              class="size-3.5"
            />
            {{ agent.name }}
          </button>
        </div>
      </UFormField>
      <UCheckbox
        v-model="overwrite"
        label="Overwrite existing skills"
        class="mb-4"
      />
      <input
        ref="fileInput"
        type="file"
        accept=".zip,.json"
        class="hidden"
        @change="onFile"
      >
      <UButton
        icon="i-lucide-upload"
        label="Choose file"
        :loading="importing"
        :disabled="!importTargets.length"
        @click="triggerImport"
      />
    </section>
  </div>
</template>
