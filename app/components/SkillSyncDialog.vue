<script setup lang="ts">
import type { AgentId, InstallMode, SkillSummary } from '#shared/types'

const props = defineProps<{ open: boolean, skill: SkillSummary | null }>()
const emit = defineEmits<{ 'update:open': [boolean] }>()
const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
})

const { agents } = useAgents()
const { refresh } = useSkills()
const toast = useToast()
const busy = ref(false)
const from = ref<AgentId>('global')
const targets = ref<AgentId[]>([])
const mode = ref<InstallMode>('copy')
const overwrite = ref(false)

watch(() => props.open, (open) => {
  if (!open || !props.skill) return
  from.value = props.skill.installedIn.includes('global') ? 'global' : props.skill.installedIn[0] ?? 'global'
  targets.value = agents.value.map(a => a.id).filter(id => !props.skill!.installedIn.includes(id) && id !== 'global')
  overwrite.value = false
}, { immediate: true })

const sources = computed(() => props.skill?.installedIn ?? [])

async function run() {
  if (!props.skill || !targets.value.length) return
  busy.value = true
  try {
    const res = await $fetch<{ synced: AgentId[] }>('/api/skills/sync', {
      method: 'POST',
      body: { id: props.skill.id, from: from.value, targets: targets.value, mode: mode.value, overwrite: overwrite.value }
    })
    toast.add({ title: `Synced ${props.skill.id}`, description: res.synced.join(', '), color: 'success', icon: 'i-lucide-check' })
    await refresh()
    emit('update:open', false)
  } catch (error) {
    toast.add({ title: 'Sync failed', description: (error as Error).message, color: 'error' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :title="`Sync ${props.skill?.name ?? ''}`"
    description="Copy this skill to other agents"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <UFormField label="Source">
          <USelect
            v-model="from"
            :items="sources.map(id => ({ label: agents.find(a => a.id === id)?.name ?? id, value: id }))"
            class="w-full"
          />
        </UFormField>
        <UFormField
          label="Targets"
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
        <UFormField label="Mode">
          <URadioGroup
            v-model="mode"
            :items="[{ label: 'Copy (independent files)', value: 'copy' }, { label: 'Symlink', value: 'symlink' }]"
          />
        </UFormField>
        <UCheckbox
          v-model="overwrite"
          label="Overwrite existing copies in targets"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton
          label="Cancel"
          color="neutral"
          variant="ghost"
          @click="emit('update:open', false)"
        />
        <UButton
          label="Sync"
          icon="i-lucide-arrow-right-left"
          :loading="busy"
          :disabled="!targets.length"
          @click="run"
        />
      </div>
    </template>
  </UModal>
</template>
