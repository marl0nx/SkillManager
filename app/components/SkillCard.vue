<script setup lang="ts">
import type { SkillSummary } from '#shared/types'

const props = defineProps<{ skill: SkillSummary }>()
const emit = defineEmits<{ open: [], sync: [], delete: [] }>()

const ALL = ['global', 'claude', 'opencode', 'codex', 'cursor', 'windsurf', 'cline', 'gemini', 'copilot'] as const
const agents = computed(() => ALL.filter(a => props.skill.installedIn.includes(a)))

const size = computed(() => {
  const bytes = props.skill.sizeBytes
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
})

const updated = computed(() => new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
  Math.round((new Date(props.skill.updatedAt).getTime() - Date.now()) / 86400000),
  'day'
))
</script>

<template>
  <article
    class="group relative flex flex-col rounded-xl border border-default bg-elevated/45 hover:border-accented hover:bg-elevated transition-colors cursor-pointer"
    @click="emit('open')"
  >
    <div class="flex items-start justify-between gap-2 px-4 pt-4">
      <div class="min-w-0">
        <h3 class="font-medium text-highlighted truncate">
          {{ skill.name }}
        </h3>
        <p class="text-xs font-mono text-dimmed truncate mt-0.5">
          {{ skill.id }}
        </p>
      </div>
      <UDropdownMenu
        :items="[
          [{ label: 'Edit skill', icon: 'i-lucide-pencil', onSelect: () => emit('open') }],
          [{ label: 'Sync to another agent', icon: 'i-lucide-arrow-right-left', onSelect: () => emit('sync') }],
          [{ label: 'Remove everywhere', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => emit('delete') }]
        ]"
      >
        <UButton
          icon="i-lucide-ellipsis"
          color="neutral"
          variant="ghost"
          size="xs"
          square
          aria-label="Skill actions"
          @click.stop
        />
      </UDropdownMenu>
    </div>

    <p class="px-4 mt-2 text-sm text-toned line-clamp-3 leading-relaxed flex-1">
      {{ skill.description || 'No description yet.' }}
    </p>

    <div class="px-4 mt-3 flex flex-wrap gap-1">
      <AgentBadge
        v-for="agent in agents"
        :key="agent"
        :agent="agent"
        compact
      />
      <span
        v-if="skill.conflictsIn.length"
        class="inline-flex items-center gap-1 rounded-full border border-warning-400/40 bg-warning-400/10 px-1.5 py-0.5 text-[11px] leading-none font-medium text-warning-600 dark:text-warning-300"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="size-3"
        />
        {{ skill.conflictsIn.length }} differ
      </span>
    </div>

    <div
      v-if="skill.tags.length"
      class="px-4 mt-2 flex flex-wrap gap-1.5"
    >
      <span
        v-for="tag in skill.tags"
        :key="tag"
        class="text-[11px] text-secondary font-medium"
      >#{{ tag }}</span>
    </div>

    <footer class="mt-4 px-4 py-2.5 border-t border-default/70 flex items-center gap-3 text-[11px] text-muted">
      <span class="flex items-center gap-1"><UIcon
        name="i-lucide-file-text"
        class="size-3"
      />{{ skill.fileCount }} {{ skill.fileCount === 1 ? 'file' : 'files' }}</span>
      <span
        v-if="skill.referenceCount"
        class="flex items-center gap-1"
        :class="skill.missingReferences ? 'text-warning-600 dark:text-warning-400' : ''"
        :title="skill.missingReferences ? `${skill.missingReferences} referenced file(s) missing` : `${skill.referenceCount} referenced file(s)`"
      >
        <UIcon
          :name="skill.missingReferences ? 'i-lucide-link-2-off' : 'i-lucide-link'"
          class="size-3"
        />{{ skill.referenceCount }}
      </span>
      <span class="flex items-center gap-1"><UIcon
        name="i-lucide-hard-drive"
        class="size-3"
      />{{ size }}</span>
      <span class="flex items-center gap-1 ml-auto"><UIcon
        name="i-lucide-clock"
        class="size-3"
      />{{ updated }}</span>
    </footer>
  </article>
</template>
