<script setup lang="ts">
/**
 * Pagination bar shared by every list view.
 * Shows a window of page numbers around the current page plus prev/next.
 */
const props = withDefaults(defineProps<{
  page: number
  pageSize: number
  total: number
}>(), {})

const emit = defineEmits<{ 'update:page': [number] }>()

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1))
const to = computed(() => Math.min(props.total, props.page * props.pageSize))

/** 1 … 4 5 [6] 7 8 … 20 */
const windowed = computed(() => {
  const count = pages.value
  const current = props.page
  const result: (number | 'gap')[] = []
  const push = (value: number | 'gap') => {
    if (result[result.length - 1] !== value) result.push(value)
  }
  for (let n = 1; n <= count; n++) {
    if (n === 1 || n === count || Math.abs(n - current) <= 1) push(n)
    else push('gap')
  }
  return result
})

function go(next: number) {
  const clamped = Math.min(pages.value, Math.max(1, next))
  if (clamped !== props.page) emit('update:page', clamped)
}
</script>

<template>
  <nav
    v-if="total > 0"
    class="flex flex-wrap items-center justify-between gap-3 pt-5 mt-2 border-t border-default"
    aria-label="Pagination"
  >
    <p class="text-xs text-muted">
      {{ from }}–{{ to }} of {{ total }}
    </p>

    <div
      v-if="pages > 1"
      class="flex items-center gap-1"
    >
      <UButton
        icon="i-lucide-chevron-left"
        color="neutral"
        variant="ghost"
        size="xs"
        square
        aria-label="Previous page"
        :disabled="page <= 1"
        @click="go(page - 1)"
      />
      <template
        v-for="(item, index) in windowed"
        :key="`${item}-${index}`"
      >
        <span
          v-if="item === 'gap'"
          class="px-1 text-xs text-dimmed"
          aria-hidden="true"
        >…</span>
        <UButton
          v-else
          :label="String(item)"
          size="xs"
          :color="item === page ? 'primary' : 'neutral'"
          :variant="item === page ? 'solid' : 'ghost'"
          :aria-current="item === page ? 'page' : undefined"
          class="min-w-7 justify-center tabular-nums"
          @click="go(item)"
        />
      </template>
      <UButton
        icon="i-lucide-chevron-right"
        color="neutral"
        variant="ghost"
        size="xs"
        square
        aria-label="Next page"
        :disabled="page >= pages"
        @click="go(page + 1)"
      />
    </div>
  </nav>
</template>
