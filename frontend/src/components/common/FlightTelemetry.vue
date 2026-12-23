<template>
  <section class="flight-telemetry" aria-label="飞控状态">
    <div v-for="item in readings" :key="item.key" class="telemetry-item" :class="item.tone">
      <span>{{ item.label }}</span>
      <strong>{{ item.text }}</strong>
    </div>
  </section>
</template>

<script setup>
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { useConnectionStore } from '../../composables/useConnectionStore'
import { flightIndicators, flightTopics, flightVoiceEnabled, flightVoiceSupported } from '../../composables/flightTelemetryTopics'

const lowBatteryPercent = 20

const modes = {
  0: '手动', 1: '定高', 2: '定点', 3: '自动任务', 4: '自动悬停',
  5: '返航', 6: '低速定点', 10: '特技', 12: '下降', 13: '飞行终止',
  14: '板外 Offboard 模式', 15: '自稳', 17: '起飞', 18: '降落', 19: '跟随',
  20: '精准降落', 21: '环绕', 22: 'VTOL 起飞'
}
const connection = useConnectionStore()
const samples = reactive({})
const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 500)
onUnmounted(() => clearInterval(clock))

function reading(item) {
  if (!flightTopics[item.key]) return { text: '未选择' }
  if (!connection.isConnected) return { text: '未连接' }
  const sample = samples[item.key]
  if (!sample) return { text: '等待数据' }
  if (now.value - sample.receivedAt > 5000) return { text: '数据超时' }
  if (item.key === 'battery') {
    const { remaining, connected } = sample.message
    if (connected === false) return { text: '电池未连接' }
    if (!Number.isFinite(remaining) || remaining < 0 || remaining > 1) return { text: '电量未知' }
    const percent = Math.round(remaining * 100)
    return { percent, text: `${percent}%`, tone: percent <= lowBatteryPercent ? 'danger' : percent <= 40 ? 'warning' : 'success' }
  }
  const state = sample.message.nav_state_user_intention ?? sample.message.nav_state
  const arming = {
    1: { armed: false, text: '已上锁' },
    2: { armed: true, text: '已解锁', tone: 'warning' }
  }[sample.message.arming_state] ?? { text: '状态未知' }
  if (!Number.isInteger(state)) return { text: '模式未知', arming }
  let tone = modes[state] ? 'info' : undefined
  if ([0, 1, 2, 6, 10, 15].includes(state)) tone = 'success'
  if ([5, 12, 18, 20].includes(state)) tone = 'warning'
  if (state === 13) tone = 'danger'
  return { state, text: modes[state] ?? `模式 ${state}`, tone, arming }
}

const readings = computed(() => {
  const [mode, battery] = flightIndicators.map(item => ({ ...item, ...reading(item) }))
  const arming = { key: 'arming', label: '解锁', ...(mode.arming ?? { text: mode.text }) }
  return [mode, battery, arming]
})

if (flightVoiceSupported) {
  const player = new Audio()
  const pending = []
  let playing = false
  let playbackId = 0
  let lowBatteryAnnounced = false
  let previousMode
  let previousArmed

  function finishPlayback() {
    playing = false
    playNext()
  }

  function playNext() {
    if (playing || !pending.length) return
    playing = true
    const id = ++playbackId
    player.src = `${import.meta.env.BASE_URL}flight-audio/${pending.shift()}.wav`
    player.play().catch(() => {
      if (id === playbackId && playing) finishPlayback()
    })
  }

  function announce(file) {
    const queuedMode = pending.findIndex(clip => clip.startsWith('mode-'))
    if (file.startsWith('mode-') && queuedMode !== -1) pending[queuedMode] = file
    else pending.push(file)
    playNext()
  }

  function stopPlayback() {
    pending.length = 0
    playbackId++
    playing = false
    player.pause()
  }

  player.addEventListener('ended', finishPlayback)
  watch([readings, flightVoiceEnabled], ([[mode, battery, arming], enabled], [, wasEnabled]) => {
    if (!enabled) {
      if (wasEnabled) stopPlayback()
      previousMode = undefined
      previousArmed = undefined
      lowBatteryAnnounced = false
      return
    }

    if (arming.armed !== undefined) {
      if (previousArmed !== undefined && arming.armed !== previousArmed) {
        announce(arming.armed ? 'armed' : 'disarmed')
      }
      previousArmed = arming.armed
    }

    if (mode.state !== undefined) {
      if (previousMode !== undefined && previousMode !== mode.state) {
        announce(`mode-${modes[mode.state] ? mode.state : 'unknown'}`)
      }
      previousMode = mode.state
    }

    if (battery.percent >= lowBatteryPercent + 5) lowBatteryAnnounced = false
    if (battery.percent <= lowBatteryPercent && !lowBatteryAnnounced) {
      lowBatteryAnnounced = true
      announce('low-battery')
    }
  })
  watch(() => flightTopics.mode, () => {
    previousMode = undefined
    previousArmed = undefined
  }, { flush: 'sync' })
  watch(() => flightTopics.battery, () => { lowBatteryAnnounced = false }, { flush: 'sync' })
  onUnmounted(() => {
    stopPlayback()
    player.removeEventListener('ended', finishPlayback)
  })
}

for (const item of flightIndicators) {
  watch(() => [flightTopics[item.key], connection.isConnected], ([topic, connected], _, onCleanup) => {
    delete samples[item.key]
    if (!topic || !connected) return
    const handler = message => {
      samples[item.key] = { message, receivedAt: Date.now() }
    }
    if (connection.subscribeTopic(topic, item.type, handler)) {
      onCleanup(() => connection.unsubscribeTopic(topic, handler))
    }
  }, { immediate: true })
}
</script>

<style scoped>
.flight-telemetry {
  display: flex;
}
.telemetry-item {
  --tone: var(--text-secondary);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  line-height: 16px;
  border-inline-end: 1px solid var(--border);
  color: var(--text-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.telemetry-item strong { color: var(--tone); }
.telemetry-item.success { --tone: var(--success); }
.telemetry-item.warning { --tone: var(--warning); }
.telemetry-item.danger { --tone: var(--danger); }
.telemetry-item.info { --tone: var(--info); }
@media (max-width: 620px) {
  .telemetry-item { padding-inline: 6px; gap: 4px; font-size: 11px; }
}
</style>
