<script setup lang="ts">
/**
 * A form field label with an optional hint that sits on its own line
 * under the label, so long hints never squeeze the label or overflow.
 */
defineProps<{
  label: string
  hint?: string
  required?: boolean
}>()
</script>

<template>
  <div class="mb-1.5">
    <div class="flex items-baseline gap-1.5">
      <span class="text-sm font-medium text-highlighted">{{ label }}</span>
      <span
        v-if="required"
        class="text-primary"
        aria-hidden="true"
      >*</span>
    </div>
    <p
      v-if="hint"
      class="mt-0.5 text-xs leading-relaxed text-muted"
    >
      {{ hint }}
    </p>
  </div>
</template>
