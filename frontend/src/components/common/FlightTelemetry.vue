<template>
  <section class="flight-telemetry" aria-label="飞控状态">
    <div v-for="item in readings" :key="item.key" class="telemetry-item" :class="[item.tone, `is-${item.key}`]">
      <span v-if="item.key === 'mode'" class="t-dot" aria-hidden="true"></span>
      <span v-if="item.key === 'arming' && item.armed !== undefined" class="t-lock" aria-hidden="true">{{ item.armed ? '🔓' : '🔒' }}</span>
      <span class="t-label">{{ item.label }}</span>
      <span v-if="item.key === 'battery' && Number.isFinite(item.percent)" class="t-bat-bar" aria-hidden="true">
        <span class="t-bat-fill" :style="{ width: `${Math.max(4, Math.min(100, item.percent))}%` }"></span>
      </span>
      <strong :title="item.text">{{ item.text }}</strong>
    </div>
  </section>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { createFlightAudio } from '../../utils/flightAudio.js'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { flightIndicators, flightTopics, flightTopicTypes, flightVoiceEnabled, flightVoiceSupported, useFlightSamples } from '../../composables/flightTelemetryTopics'
import { flightReading, lowBatteryPercent } from '../../utils/flightTelemetry.js'

const connection = useConnectionStore()
const samples = useFlightSamples(connection)
const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 500)
onUnmounted(() => clearInterval(clock))

function reading(item) {
  if (!flightTopics[item.key]) return { text: '未选择' }
  if (!connection.isConnected) return { text: '未连接' }
  const sample = samples[item.key]
  if (!sample) return { text: '等待数据' }
  if (now.value - sample.receivedAt > 5000) return { text: '数据超时' }
  return flightReading(sample.type, sample.message)
}

const readings = computed(() => {
  const [mode, battery] = flightIndicators.map(item => ({ ...item, ...reading(item) }))
  const arming = { key: 'arming', label: '解锁', ...(mode.arming ?? { text: mode.text }) }
  return [mode, battery, arming]
})

if (flightVoiceSupported) {
  const { announce, stop: stopPlayback } = createFlightAudio(() => new Audio(), import.meta.env.BASE_URL)
  let lowBatteryAnnounced = false
  let previousMode
  let previousArmed

  watch([readings, flightVoiceEnabled], ([[mode, battery, arming], enabled], [, wasEnabled]) => {
    if (!enabled) {
      if (wasEnabled) stopPlayback()
      previousMode = undefined
      previousArmed = undefined
      lowBatteryAnnounced = false
      return
    }

    if (arming.armed !== undefined && previousArmed !== undefined && arming.armed !== previousArmed) {
      announce(arming.armed ? 'armed' : 'disarmed')
    }
    previousArmed = arming.armed

    if (mode.state !== undefined && previousMode !== undefined && previousMode !== mode.state) {
      announce(mode.clip)
    }
    previousMode = mode.state

    if (battery.percent >= lowBatteryPercent + 5) lowBatteryAnnounced = false
    if (battery.percent <= lowBatteryPercent && !lowBatteryAnnounced) {
      lowBatteryAnnounced = true
      announce('low-battery')
    }
  })
  watch([() => flightTopics.mode, () => flightTopicTypes.mode, () => connection.isConnected], () => {
    previousMode = undefined
    previousArmed = undefined
  }, { flush: 'sync' })
  watch([() => flightTopics.battery, () => flightTopicTypes.battery], () => { lowBatteryAnnounced = false }, { flush: 'sync' })
  onUnmounted(stopPlayback)
}

</script>

<style scoped>
.flight-telemetry {
  display: flex;
  align-items: center;
}
.telemetry-item {
  --tone: var(--text-secondary);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 11px;
  height: 22px;
  line-height: 1;
  border-inline-end: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 11.5px;
  white-space: nowrap;
}
.telemetry-item strong {
  color: var(--tone);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  max-width: 16ch;
  overflow: hidden;
  text-overflow: ellipsis;
}
.telemetry-item.success { --tone: var(--success); }
.telemetry-item.warning { --tone: var(--warning); }
.telemetry-item.danger { --tone: var(--danger); }
.telemetry-item.info { --tone: var(--info); }

.t-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--tone);
  flex: 0 0 auto;
}

.t-lock {
  font-size: 11px;
  line-height: 1;
}

.t-bat-bar {
  width: 30px;
  height: 6px;
  border-radius: 999px;
  background: var(--neutral-15);
  overflow: hidden;
  flex: 0 0 auto;
}

.t-bat-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--tone);
  transition: width 0.25s ease;
}

.telemetry-item.is-arming.warning strong {
  text-shadow: 0 0 10px var(--warning-soft);
}
@media (max-width: 740px) {
  .flight-telemetry {
    display: grid;
    grid-template-columns: 1.5fr 1fr 1fr;
    min-width: 0;
  }
  .telemetry-item {
    flex-direction: column;
    justify-content: center;
    height: auto;
    min-width: 0;
    gap: 2px;
    font-size: 10.5px;
    padding: 0 4px;
  }
  .telemetry-item:last-child { border: 0; }
  .telemetry-item strong { max-width: 100%; font-size: 11.5px; }
}
</style>
