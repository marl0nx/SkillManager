<script setup lang="ts">
import type { AgentId, SkillDetail, SkillFileWrite, SkillInput } from '#shared/types'

const props = defineProps<{
  open: boolean
  /** Existing skill to edit, or null for a new one. */
  skill: SkillDetail | null
}>()
const emit = defineEmits<{ 'update:open': [boolean], 'saved': [] }>()
const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
})

const { agents } = useAgents()
const { save } = useSkills()
const saving = ref(false)

const form = reactive({
  name: '',
  description: '',
  content: '',
  tags: [] as string[],
  targets: ['global'] as AgentId[],
  license: ''
})
const fileDraft = ref<SkillFileWrite[]>([])

watch(() => props.open, (open) => {
  if (!open) return
  if (props.skill) {
    form.name = props.skill.name
    form.description = props.skill.description
    form.content = props.skill.content
    form.tags = [...props.skill.tags]
    form.targets = [...props.skill.installedIn]
    form.license = props.skill.license ?? ''
    fileDraft.value = []
  } else {
    form.name = ''
    form.description = ''
    form.content = '# My skill\n\n'
    form.tags = []
    form.targets = ['global']
    form.license = ''
    fileDraft.value = []
  }
}, { immediate: true })

const tagInput = ref('')
const addTag = () => {
  const tag = tagInput.value.trim().toLowerCase().replace(/\s+/g, '-')
  if (tag && !form.tags.includes(tag)) form.tags.push(tag)
  tagInput.value = ''
}

const canSave = computed(() => form.name.trim() && form.description.trim() && form.targets.length)

async function onSave() {
  if (!canSave.value) return
  saving.value = true
  try {
    const input: SkillInput = {
      name: form.name,
      description: form.description,
      content: form.content,
      tags: form.tags,
      targets: form.targets,
      // Keep frontmatter fields the editor does not know about (compatibility,
      // allowed-tools, …) instead of dropping them on save.
      frontmatter: {
        ...(props.skill?.frontmatter ?? {}),
        license: form.license || undefined
      },
      files: fileDraft.value
    }
    await save(input, props.skill ? { agent: props.skill.agent, id: props.skill.id } : undefined)
    emit('update:open', false)
    emit('saved')
  } catch (error) {
    useToast().add({ title: 'Could not save skill', description: (error as Error).message, color: 'error' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <USlideover
    v-model:open="isOpen"
    :title="props.skill ? `Edit ${props.skill.id}` : 'New skill'"
    :ui="{ content: 'max-w-3xl' }"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <UFormField
          label="Name"
          required
        >
          <UInput
            v-model="form.name"
            placeholder="Design Review"
            class="w-full"
          />
        </UFormField>
        <UFormField>
          <template #label>
            <FieldLabel
              label="Description"
              required
              hint="The agent reads this to decide when to load the skill"
            />
          </template>
          <UTextarea
            v-model="form.description"
            :rows="2"
            autoresize
            class="w-full"
          />
        </UFormField>

        <UFormField>
          <template #label>
            <FieldLabel
              label="Targets"
              required
              hint="Global keeps one copy in ~/.agents/skills and symlinks it into agents"
            />
          </template>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="agent in agents"
              :key="agent.id"
              size="xs"
              :color="form.targets.includes(agent.id) ? 'primary' : 'neutral'"
              :variant="form.targets.includes(agent.id) ? 'solid' : 'outline'"
              :icon="form.targets.includes(agent.id) ? 'i-lucide-check' : 'i-lucide-plus'"
              :label="agent.name"
              @click="form.targets.includes(agent.id) ? form.targets = form.targets.filter(t => t !== agent.id) : form.targets.push(agent.id)"
            />
          </div>
        </UFormField>

        <UFormField label="Tags">
          <div class="flex gap-2">
            <UInput
              v-model="tagInput"
              placeholder="design"
              class="flex-1"
              @keydown.enter.prevent="addTag"
            />
            <UButton
              icon="i-lucide-plus"
              label="Add"
              color="neutral"
              @click="addTag"
            />
          </div>
          <div class="flex flex-wrap gap-1.5 mt-2">
            <UBadge
              v-for="tag in form.tags"
              :key="tag"
              color="primary"
              variant="subtle"
              class="gap-1"
            >
              #{{ tag }}
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="link"
                square
                @click="form.tags = form.tags.filter(t => t !== tag)"
              />
            </UBadge>
          </div>
        </UFormField>

        <UFormField label="License">
          <UInput
            v-model="form.license"
            placeholder="MIT"
            class="w-40"
          />
        </UFormField>

        <UFormField>
          <template #label>
            <FieldLabel
              label="SKILL.md body"
              hint="Markdown instructions, without the frontmatter"
            />
          </template>
          <UTextarea
            v-model="form.content"
            :rows="14"
            class="w-full font-mono text-sm"
          />
        </UFormField>

        <SkillFilesPanel
          v-if="props.skill"
          v-model:draft="fileDraft"
          :agent="props.skill.agent"
          :skill-id="props.skill.id"
          :files="props.skill.files"
          :references="props.skill.references"
        />
        <p
          v-else
          class="text-xs text-muted"
        >
          References can be added after the skill is created and reopened for editing.
        </p>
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
          label="Save skill"
          icon="i-lucide-check"
          :loading="saving"
          :disabled="!canSave"
          @click="onSave"
        />
      </div>
    </template>
  </USlideover>
</template>
