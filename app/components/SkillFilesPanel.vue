<script setup lang="ts">
import type { AgentId, SkillDetail, SkillFileWrite } from '#shared/types'

/**
 * Supporting files of a skill: references/, scripts/, assets/…
 * Shows which ones SKILL.md mentions, lets you open, edit, add and remove them.
 * Changes are collected and saved together with the skill.
 */
const props = defineProps<{
  agent: AgentId
  skillId: string
  files: string[]
  references: SkillDetail['references']
  /** Existing files being edited/added in the form. */
  draft: SkillFileWrite[]
}>()

const emit = defineEmits<{ 'update:draft': [SkillFileWrite[]] }>()

const toast = useToast()
const openPath = ref<string | null>(null)
const openContent = ref('')
const openBinary = ref(false)
const loadingFile = ref(false)
const newPath = ref('')
const newContent = ref('')
const adding = ref(false)

/** Files that exist in the folder but are not mentioned in SKILL.md. */
const unreferenced = computed(() => props.files.filter(f => f !== 'SKILL.md' && !props.references.some(r => r.path === f)))
const allPaths = computed(() => [...new Set([...props.references.filter(r => r.exists).map(r => r.path), ...props.files.filter(f => f !== 'SKILL.md')])].sort())

function draftFor(path: string): SkillFileWrite | undefined {
  return props.draft.find(f => f.path === path)
}

function setDraft(path: string, content: string | undefined) {
  const rest = props.draft.filter(f => f.path !== path)
  emit('update:draft', content === undefined ? rest : [...rest, { path, content }])
}

async function open(path: string) {
  const pending = draftFor(path)
  if (pending && pending.content !== undefined) {
    openPath.value = path
    openContent.value = pending.content
    openBinary.value = false
    return
  }
  loadingFile.value = true
  try {
    const res = await $fetch<{ content: string | null, binary: boolean }>(`/api/skills/${props.agent}/${props.skillId}/file`, { query: { path } })
    openPath.value = path
    openContent.value = res.content ?? ''
    openBinary.value = res.binary
  } catch (error) {
    toast.add({ title: `Could not open ${path}`, description: (error as Error).message, color: 'error' })
  } finally {
    loadingFile.value = false
  }
}

function onEditContent(value: string) {
  if (!openPath.value) return
  openContent.value = value
  setDraft(openPath.value, value)
}

function closeOpen() {
  openPath.value = null
  openContent.value = ''
  openBinary.value = false
}

function startAdd() {
  adding.value = true
  newPath.value = 'references/'
  newContent.value = ''
}

function confirmAdd() {
  const path = newPath.value.trim().replace(/^\/+/, '')
  if (!path || path.endsWith('/')) {
    toast.add({ title: 'Enter a file path, e.g. references/guide.md', color: 'warning' })
    return
  }
  setDraft(path, newContent.value)
  adding.value = false
  open(path)
}

function removeDraft(path: string) {
  setDraft(path, undefined)
  if (openPath.value === path) closeOpen()
}

function isModified(path: string) {
  return !!draftFor(path)
}
</script>

<template>
  <div class="rounded-lg border border-default bg-default/40">
    <div class="flex items-center justify-between gap-2 px-3 py-2 border-b border-default/70">
      <div class="flex items-center gap-2 text-sm font-medium text-highlighted">
        <UIcon
          name="i-lucide-folder-open"
          class="size-4 text-primary"
        />
        References &amp; files
        <span class="text-xs font-normal text-muted">{{ allPaths.length }}</span>
      </div>
      <UButton
        icon="i-lucide-plus"
        label="Add file"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="startAdd"
      />
    </div>

    <div class="divide-y divide-default/70">
      <div
        v-for="path in allPaths"
        :key="path"
        class="px-3 py-1.5 text-xs"
      >
        <div class="flex items-center gap-2">
          <UIcon
            :name="isModified(path) ? 'i-lucide-circle-dot' : 'i-lucide-file-text'"
            class="size-3.5 shrink-0"
            :class="isModified(path) ? 'text-primary' : 'text-muted'"
          />
          <button
            type="button"
            class="font-mono text-toned hover:text-highlighted truncate text-left flex-1"
            @click="open(path)"
          >
            {{ path }}
          </button>
          <span
            v-if="isModified(path)"
            class="text-[10px] text-primary"
          >unsaved</span>
          <UButton
            v-if="draftFor(path) || unreferenced.includes(path)"
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="ghost"
            square
            :aria-label="`Remove ${path}`"
            @click="removeDraft(path)"
          />
        </div>
        <p
          v-if="!openPath || openPath !== path"
          class="pl-5.5 mt-0.5 text-[11px] text-muted"
        >
          <template v-if="!references.some(r => r.path === path)">
            not linked from SKILL.md
          </template>
          <template v-else-if="!references.find(r => r.path === path)?.exists && !draftFor(path)">
            missing
          </template>
        </p>

        <div
          v-if="openPath === path"
          class="mt-2 pl-5"
        >
          <div
            v-if="loadingFile"
            class="text-muted text-[11px]"
          >
            Loading…
          </div>
          <div
            v-else-if="openBinary"
            class="text-muted text-[11px]"
          >
            Binary file, cannot be edited here.
          </div>
          <template v-else>
            <UTextarea
              :model-value="openContent"
              :rows="8"
              class="w-full font-mono text-xs"
              @update:model-value="onEditContent"
            />
            <div class="flex justify-end gap-1.5 mt-1.5">
              <UButton
                label="Close"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="closeOpen"
              />
            </div>
          </template>
        </div>
      </div>

      <p
        v-if="!allPaths.length && !adding"
        class="px-3 py-3 text-xs text-muted"
      >
        No references yet. Add files under <code class="font-mono">references/</code> and link them from SKILL.md, e.g. <code class="font-mono">references/guide.md</code>.
      </p>
    </div>

    <div
      v-if="adding"
      class="border-t border-default/70 px-3 py-2 flex flex-col gap-2"
    >
      <UInput
        v-model="newPath"
        placeholder="references/guide.md"
        class="w-full font-mono text-xs"
        size="xs"
        @keydown.enter.prevent="confirmAdd"
      />
      <UTextarea
        v-model="newContent"
        :rows="4"
        placeholder="File content (markdown, script, …)"
        class="w-full font-mono text-xs"
      />
      <div class="flex justify-end gap-1.5">
        <UButton
          label="Cancel"
          size="xs"
          color="neutral"
          variant="ghost"
          @click="adding = false"
        />
        <UButton
          label="Add"
          size="xs"
          icon="i-lucide-check"
          @click="confirmAdd"
        />
      </div>
    </div>
  </div>
</template>
