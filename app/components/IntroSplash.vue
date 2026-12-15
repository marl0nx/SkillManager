<script setup lang="ts">
/**
 * One-time page-load intro: the logo card bursts in on a umber swoosh,
 * sparks fly off it, the wordmark slides in, then the whole curtain sweeps away.
 * Plays once per browser tab (sessionStorage) and is skipped with reduced motion.
 */
const STORAGE_KEY = 'skillmgr-intro-played'
const DURATION_MS = 3200

const visible = ref(false)
const leaving = ref(false)

const timers: ReturnType<typeof setTimeout>[] = []
const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms))

onMounted(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || sessionStorage.getItem(STORAGE_KEY)) return
  sessionStorage.setItem(STORAGE_KEY, '1')
  visible.value = true
  document.documentElement.style.overflow = 'hidden'
  playSwoosh()
  later(() => {
    leaving.value = true
  }, DURATION_MS - 700)
  later(() => {
    visible.value = false
    document.documentElement.style.overflow = ''
  }, DURATION_MS)
})

onBeforeUnmount(() => {
  timers.forEach(clearTimeout)
  document.documentElement.style.overflow = ''
})

/** A synthesized whoosh: filtered noise sweeping up, with a low thump at the burst. */
function playSwoosh() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    // Noise buffer
    const length = Math.floor(ctx.sampleRate * 1.1)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer

    // Sweeping band-pass: rises into the hit, falls off after
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    filter.frequency.setValueAtTime(300, now)
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.32)
    filter.frequency.exponentialRampToValueAtTime(700, now + 0.85)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.35, now + 0.3)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95)

    noise.connect(filter).connect(gain).connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 1.1)

    // Low thump on impact
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(120, now + 0.3)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.6)
    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.0001, now + 0.3)
    thumpGain.gain.exponentialRampToValueAtTime(0.5, now + 0.32)
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75)
    osc.connect(thumpGain).connect(ctx.destination)
    osc.start(now + 0.3)
    osc.stop(now + 0.8)

    setTimeout(() => ctx.close(), 1500)
  } catch {
    // Audio is optional; never block the intro on it.
  }
}

// Deterministic spark directions so SSR and client markup match.
const sparks = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2
  const distance = 120 + (i % 3) * 55
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    delay: 280 + (i % 4) * 18,
    size: 6 + (i % 3) * 4
  }
})
</script>

<template>
  <Transition name="splash">
    <div
      v-if="visible"
      class="intro-splash fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[var(--ui-bg)]"
      :class="{ 'intro-leaving': leaving }"
      aria-hidden="true"
    >
      <!-- swoosh arcs -->
      <div class="intro-swoosh intro-swoosh-a" />
      <div class="intro-swoosh intro-swoosh-b" />

      <!-- sparks -->
      <span
        v-for="(spark, i) in sparks"
        :key="i"
        class="intro-spark"
        :style="{
          '--dx': `${spark.x}px`,
          '--dy': `${spark.y}px`,
          '--delay': `${spark.delay}ms`,
          'width': `${spark.size}px`,
          'height': `${spark.size}px`
        }"
      />

      <div class="relative flex flex-col items-center gap-5">
        <div class="intro-logo">
          <img
            src="/logo.svg"
            alt=""
            width="132"
            height="132"
            class="size-32 drop-shadow-[0_18px_40px_rgba(0,0,0,.45)]"
          >
        </div>
        <div class="intro-word text-center">
          <p class="font-display text-3xl font-semibold text-highlighted">
            Skill Manager
          </p>
          <p class="text-xs text-muted mt-1 tracking-wide">
            local files, no cloud
          </p>
        </div>
      </div>
    </div>
  </Transition>
</template>
