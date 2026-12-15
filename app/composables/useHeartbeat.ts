/**
 * Keeps the CLI-managed server alive while the page is open.
 * The CLI server exits when heartbeats stop, which closes the session
 * automatically when the tab is closed.
 */
export function useHeartbeat(): { managed: Ref<boolean> } {
  const managed = ref(false)
  let timer: ReturnType<typeof setInterval> | undefined

  const beat = async () => {
    try {
      const res = await $fetch<{ managed: boolean }>('/api/system/heartbeat', { method: 'POST' })
      managed.value = res.managed
    } catch {
      // Server gone — nothing to do.
    }
  }

  onMounted(() => {
    beat()
    timer = setInterval(beat, 1000)
  })
  onBeforeUnmount(() => clearInterval(timer))

  return { managed }
}
