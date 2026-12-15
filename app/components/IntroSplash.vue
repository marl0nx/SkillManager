<script setup lang="ts">
/**
 * Page-load intro. The brand marks of the supported agents drift in from the
 * edges and converge into the Skill Manager logo, which settles with a soft
 * pulse; the wordmark follows and the curtain fades out.
 * Plays once per browser tab (sessionStorage) and is skipped with reduced motion.
 */
import type { AgentId } from '#shared/types'

const STORAGE_KEY = 'skillmgr-intro-played'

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
  const total = SHAKE_AT + 1250
  later(() => {
    leaving.value = true
  }, total - 700)
  later(() => {
    visible.value = false
    document.documentElement.style.overflow = ''
  }, total)
})

onBeforeUnmount(() => {
  timers.forEach(clearTimeout)
  document.documentElement.style.overflow = ''
})

/** A soft synthesized whoosh: filtered noise rising into a quiet low thump. */
function playSwoosh() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    const length = Math.floor(ctx.sampleRate * 1.1)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.2
    filter.frequency.setValueAtTime(250, now)
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.45)
    filter.frequency.exponentialRampToValueAtTime(500, now + 1.1)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.45)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25)

    noise.connect(filter).connect(gain).connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 1.4)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(90, now + 0.5)
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.95)
    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.0001, now + 0.5)
    thumpGain.gain.exponentialRampToValueAtTime(0.22, now + 0.54)
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05)
    osc.connect(thumpGain).connect(ctx.destination)
    osc.start(now + 0.5)
    osc.stop(now + 1.1)

    setTimeout(() => ctx.close(), 1800)
  } catch {
    // Audio is optional.
  }
}

/**
 * The agent marks orbit the logo clockwise at a constant speed. One by one
 * (every `STAGGER` ms) a mark peels off its orbit and spirals inward while
 * fading, so the ring empties from the first to the last mark.
 * All marks share one rotation clock, so their spacing never changes.
 */
const MARKS: AgentId[] = ['claude', 'opencode', 'codex', 'cursor', 'windsurf', 'cline', 'gemini', 'copilot']
const ORBIT_RADIUS = 190
const ORBIT_SPEED = 70 // degrees per second, clockwise
const STAGGER = 190 // ms between two marks starting their descent
const DESCENT = 820 // ms a mark takes to reach the logo
const FIRST_AT = 480 // ms before the first mark leaves the orbit

const marks = MARKS.map((agent, i) => ({
  agent,
  // Angle where the mark is when its descent begins (clockwise from the top).
  angle: (i / MARKS.length) * 360 + (FIRST_AT + i * STAGGER) / 1000 * ORBIT_SPEED,
  at: FIRST_AT + i * STAGGER
}))

/** Last mark lands, then the logo shakes and flashes. */
const LAND_AT = FIRST_AT + (MARKS.length - 1) * STAGGER + DESCENT
const SHAKE_AT = LAND_AT + 240
</script>

<template>
  <Transition name="splash">
    <div
      v-if="visible"
      class="intro-splash fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[var(--ui-bg)]"
      :class="{ 'intro-leaving': leaving }"
      aria-hidden="true"
    >
      <!-- soft sweep in the background -->
      <div class="intro-swoosh intro-swoosh-a" />

      <div class="relative flex flex-col items-center gap-6">
        <div class="relative size-40 flex items-center justify-center">
          <!-- agent marks orbit the logo and spiral into it, one after another -->
          <span
            v-for="mark in marks"
            :key="mark.agent"
            class="intro-mark"
            :style="{
              '--r': `${ORBIT_RADIUS}px`,
              '--angle': `${mark.angle}deg`,
              '--at': `${mark.at}ms`,
              '--dur': `${DESCENT}ms`,
              '--speed': `${ORBIT_SPEED}deg`
            }"
          >
            <AgentLogo
              :agent="mark.agent"
              class="size-7 text-highlighted"
            />
          </span>

          <!-- ripple on each impact -->
          <span
            class="intro-ring"
            :style="{ '--at': `${LAND_AT}ms` }"
          />

          <div
            class="intro-logo relative"
            :style="{ '--shake-at': `${SHAKE_AT}ms`, '--land-at': `${LAND_AT}ms` }"
          >
            <img
              src="/logo.svg"
              alt=""
              width="144"
              height="144"
              class="size-36"
            >
          </div>
        </div>

        <div class="intro-word text-center">
          <p class="font-display text-3xl font-semibold text-highlighted">
            Skill Manager
          </p>
          <p class="text-xs text-muted mt-1.5 tracking-wide">
            local files, no cloud
          </p>
        </div>
      </div>
    </div>
  </Transition>
</template>
