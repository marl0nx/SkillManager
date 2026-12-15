<script setup lang="ts">
useHeartbeat()
const { refresh: refreshAgents } = useAgents()
const { skills, refresh: refreshSkills } = useSkills()
const route = useRoute()

onMounted(() => {
  refreshAgents()
  refreshSkills()
})

const nav = computed(() => [
  { label: 'Skills', to: '/', icon: 'i-lucide-library', active: route.path === '/' },
  { label: 'MCP', to: '/mcp', icon: 'i-lucide-plug', active: route.path.startsWith('/mcp') },
  { label: 'Discover', to: '/discover', icon: 'i-lucide-compass', active: route.path.startsWith('/discover') },
  { label: 'Import / Export', to: '/transfer', icon: 'i-lucide-arrow-down-up', active: route.path.startsWith('/transfer') },
  { label: 'Settings', to: '/settings', icon: 'i-lucide-sliders-horizontal', active: route.path.startsWith('/settings') }
])

const recent = computed(() =>
  [...skills.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3)
)

const relative = (iso: string) => new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
  Math.round((new Date(iso).getTime() - Date.now()) / 86400000),
  'day'
)
</script>

<template>
  <div class="flex min-h-screen paper-grain">
    <aside class="hidden md:flex w-64 shrink-0 flex-col border-r border-default/70 px-4 py-6 sticky top-0 h-screen">
      <NuxtLink
        to="/"
        class="flex items-center gap-3 px-1.5 mb-8 group"
      >
        <img
          src="/logo.svg"
          alt=""
          width="36"
          height="36"
          class="size-9 rounded-lg shadow-sm"
        >
        <span class="leading-none">
          <span class="block font-display text-lg font-semibold text-highlighted">Skill Manager</span>
          <span class="block text-[11px] text-muted mt-1 tracking-wide">local files, no cloud</span>
        </span>
      </NuxtLink>

      <nav
        class="flex flex-col gap-0.5"
        aria-label="Main"
      >
        <NuxtLink
          v-for="item in nav"
          :key="item.to"
          :to="item.to"
          class="nav-link flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-toned"
          :class="{ 'nav-link-active font-medium': item.active }"
          :aria-current="item.active ? 'page' : undefined"
        >
          <UIcon
            :name="item.icon"
            class="size-4"
            :class="item.active ? 'text-primary' : 'text-muted'"
          />
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="mt-auto space-y-4 px-1.5">
        <div class="rounded-lg border border-default/70 bg-elevated/40 p-3">
          <p class="text-[11px] text-muted">
            Last changes
          </p>
          <ul
            v-if="recent.length"
            class="mt-2 space-y-1.5"
          >
            <li
              v-for="skill in recent"
              :key="skill.id"
              class="flex items-center gap-2 text-[12px] text-toned truncate"
            >
              <UIcon
                name="i-lucide-box"
                class="size-3 shrink-0 text-muted"
              />
              <span class="truncate">{{ skill.name }}</span>
              <span class="ml-auto shrink-0 text-[10px] text-dimmed">{{ relative(skill.updatedAt) }}</span>
            </li>
          </ul>
          <p
            v-else
            class="mt-2 text-[12px] text-dimmed"
          >
            No skills yet. <NuxtLink
              to="/discover"
              class="text-primary hover:underline"
            >Discover one</NuxtLink>.
          </p>
          <p class="mt-3 pt-2 border-t border-default/70 text-[11px] text-muted">
            {{ skills.length }} skills on disk
          </p>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-[11px] text-dimmed">v0.1.0</span>
          <UColorModeButton size="xs" />
        </div>
      </div>
    </aside>

    <main class="flex-1 min-w-0">
      <div class="md:hidden flex items-center justify-between border-b border-default px-4 py-3 sticky top-0 bg-default/90 backdrop-blur z-20">
        <NuxtLink
          to="/"
          class="flex items-center gap-2 font-display font-semibold"
        >
          <img
            src="/logo.svg"
            alt=""
            width="28"
            height="28"
            class="size-7 rounded-md"
          >
          Skill Manager
        </NuxtLink>
        <div class="flex gap-1">
          <UButton
            v-for="item in nav"
            :key="item.to"
            :to="item.to"
            :icon="item.icon"
            color="neutral"
            :variant="item.active ? 'soft' : 'ghost'"
            size="sm"
            square
            :aria-label="item.label"
          />
        </div>
      </div>
      <slot />
    </main>
  </div>
</template>
