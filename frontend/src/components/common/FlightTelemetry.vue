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
import { flightIndicators, flightTopics } from '../../composables/flightTelemetryTopics'

const modes = {
  0: '手动', 1: '定高', 2: '定点', 3: '自动任务', 4: '自动悬停',
  5: '返航', 6: '低速定点', 10: '特技', 12: '下降', 13: '飞行终止',
  14: 'Offboard', 15: '自稳', 17: '起飞', 18: '降落', 19: '跟随',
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
    return { text: `${percent}%`, tone: percent <= 20 ? 'danger' : percent <= 40 ? 'warning' : 'success' }
  }
  const state = sample.message.nav_state_user_intention ?? sample.message.nav_state
  if (!Number.isInteger(state)) return { text: '模式未知' }
  let tone = modes[state] ? 'info' : undefined
  if ([0, 1, 2, 6, 10, 15].includes(state)) tone = 'success'
  if ([5, 12, 18, 20].includes(state)) tone = 'warning'
  if (state === 13) tone = 'danger'
  return { text: modes[state] ?? `模式 ${state}`, tone }
}

const readings = computed(() => flightIndicators.map(item => ({ ...item, ...reading(item) })))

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
