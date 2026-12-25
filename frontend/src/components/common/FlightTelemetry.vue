<template>
  <div ref="rootRef" class="flight-telemetry-wrap">
    <button
      type="button"
      class="flight-telemetry"
      :class="{ 'is-empty': !hasConfiguredTopic, 'is-open': showPopover }"
      :aria-expanded="showPopover"
      aria-label="飞控状态与遥测配置"
      :title="hasConfiguredTopic ? '点击配置飞控遥测话题与语音播报' : '点击绑定飞控模式与电池话题'"
      @click="togglePopover"
    >
      <template v-if="!hasConfiguredTopic">
        <span class="t-plane-icon" aria-hidden="true">✈</span>
        <span class="t-empty-label">飞控遥测</span>
        <span class="t-empty-action">配置</span>
      </template>

      <template v-else>
        <div
          v-for="item in readings"
          :key="item.key"
          class="telemetry-item"
          :class="[item.tone, `is-${item.key}`]"
        >
          <span v-if="item.key === 'mode'" class="t-dot" aria-hidden="true"></span>
          <span v-if="item.key === 'arming' && item.armed !== undefined" class="t-lock" aria-hidden="true">{{ item.armed ? '🔓' : '🔒' }}</span>
          <span class="t-label">{{ item.label }}</span>
          <span v-if="item.key === 'battery' && Number.isFinite(item.percent)" class="t-bat-bar" aria-hidden="true">
            <span class="t-bat-fill" :style="{ width: `${Math.max(4, Math.min(100, item.percent))}%` }"></span>
          </span>
          <strong :title="item.text">{{ item.text }}</strong>
        </div>
      </template>
    </button>

    <transition name="telemetry-pop">
      <div v-if="showPopover" class="telemetry-popover" role="dialog" aria-label="飞控遥测配置" @click.stop>
        <div class="tp-header">
          <div>
            <strong>飞控遥测与语音</strong>
            <small>绑定话题后实时显示于顶部状态栏</small>
          </div>
          <button type="button" class="tp-close" aria-label="关闭" @click="showPopover = false">
            <el-icon :size="13"><Close /></el-icon>
          </button>
        </div>

        <div class="tp-fields">
          <div v-for="item in flightIndicators" :key="item.key" class="tp-field">
            <label :for="`ft-${item.key}`">{{ item.label }}话题</label>
            <el-select
              :id="`ft-${item.key}`"
              :model-value="flightTopics[item.key]"
              clearable
              filterable
              size="small"
              :loading="loadingTopics"
              placeholder="选择对应话题…"
              @visible-change="v => v && loadTopics()"
              @update:model-value="name => setFlightTopic(item, name, availableTopics)"
            >
              <el-option
                v-for="name in flightTopicOptions(item, availableTopics)"
                :key="name"
                :label="name"
                :value="name"
              />
            </el-select>
          </div>

          <div class="tp-field tp-field--inline">
            <label>语音告警播报</label>
            <div class="tp-switch-row">
              <span v-if="!flightVoiceSupported" class="tp-muted">浏览器不支持</span>
              <el-switch
                v-model="flightVoiceEnabled"
                :disabled="!flightVoiceSupported"
                aria-label="飞控语音播报"
              />
            </div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Close } from '@element-plus/icons-vue'
import { createFlightAudio } from '../../utils/flightAudio.js'
import { useConnectionStore } from '../../composables/useConnectionStore'
import {
  flightIndicators,
  flightTopics,
  flightTopicOptions,
  flightTopicTypes,
  flightVoiceEnabled,
  flightVoiceSupported,
  setFlightTopic,
  useFlightSamples
} from '../../composables/flightTelemetryTopics'
import { flightReading, lowBatteryPercent } from '../../utils/flightTelemetry.js'

const connection = useConnectionStore()
const samples = useFlightSamples(connection)
const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 500)

const rootRef = ref(null)
const showPopover = ref(false)
const availableTopics = ref([])
const loadingTopics = ref(false)

const hasConfiguredTopic = computed(() =>
  Boolean(flightTopics.mode || flightTopics.battery)
)

const loadTopics = async () => {
  if (!connection.isConnected || loadingTopics.value) return
  loadingTopics.value = true
  try {
    const list = await connection.getTopics()
    availableTopics.value = (list || [])
      .filter(t => t?.name)
      .map(t => ({ name: t.name, messageType: t.message_type || t.messageType || 'unknown' }))
      .sort((a, b) => a.name.localeCompare(b.name))
    for (const item of flightIndicators) {
      const name = flightTopics[item.key]
      if (name) setFlightTopic(item, name, availableTopics.value)
    }
  } catch { /* ignore */ } finally {
    loadingTopics.value = false
  }
}

const togglePopover = () => {
  showPopover.value = !showPopover.value
  if (showPopover.value) loadTopics()
}

const onDocClick = (event) => {
  if (!showPopover.value) return
  if (rootRef.value?.contains(event.target)) return
  if (event.target?.closest?.('.el-select-dropdown')) return
  showPopover.value = false
}

onMounted(() => document.addEventListener('click', onDocClick))
onUnmounted(() => {
  clearInterval(clock)
  document.removeEventListener('click', onDocClick)
})

function reading(item) {
  if (!flightTopics[item.key]) return { text: '未绑定' }
  if (!connection.isConnected) return { text: '未连接' }
  const sample = samples[item.key]
  if (!sample) return { text: '等待数据' }
  if (now.value - sample.receivedAt > 5000) return { text: '超时' }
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
.flight-telemetry-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.flight-telemetry {
  display: flex;
  align-items: center;
  height: 100%;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font-family: inherit;
  cursor: pointer;
  border-radius: 11px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.flight-telemetry:hover,
.flight-telemetry.is-open {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.flight-telemetry.is-empty {
  gap: 6px;
  padding: 0 11px;
  font-size: 11.5px;
  white-space: nowrap;
}

.t-plane-icon {
  font-size: 12px;
  color: var(--accent);
}

.t-empty-label {
  color: var(--text-secondary);
  font-weight: 500;
}

.t-empty-action {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10.5px;
  font-weight: 600;
}

.telemetry-item {
  --tone: var(--text-secondary);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  height: 22px;
  line-height: 1;
  border-inline-end: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 11.5px;
  white-space: nowrap;
}

.telemetry-item:last-child {
  border-inline-end: 0;
}

.telemetry-item strong {
  color: var(--tone);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  max-width: 14ch;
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
  width: 28px;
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

.telemetry-popover {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: 310px;
  max-width: calc(100vw - 24px);
  padding: 13px 14px;
  border-radius: 14px;
  background: var(--surface-glass-solid);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
  border: 1px solid var(--border-strong);
  box-shadow: var(--shadow-lg), inset 0 1px 0 var(--glass-specular);
  z-index: 3000;
}

.telemetry-popover::before {
  content: '';
  position: absolute;
  top: -5px;
  right: 36px;
  width: 9px;
  height: 9px;
  background: var(--surface-glass-solid);
  border-left: 1px solid var(--border-strong);
  border-top: 1px solid var(--border-strong);
  transform: rotate(45deg);
}

.tp-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--border-muted);
}

.tp-header strong {
  display: block;
  font-size: 13px;
  font-weight: 650;
  color: var(--text-primary);
}

.tp-header small {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
}

.tp-close {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.tp-close:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.tp-fields {
  display: grid;
  gap: 10px;
}

.tp-field {
  display: grid;
  gap: 5px;
}

.tp-field label {
  font-size: 11.5px;
  color: var(--text-secondary);
}

.tp-field--inline {
  grid-template-columns: 1fr auto;
  align-items: center;
  padding-top: 6px;
  border-top: 1px solid var(--border-muted);
}

.tp-switch-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tp-muted {
  font-size: 11px;
  color: var(--text-muted);
}

.telemetry-pop-enter-active,
.telemetry-pop-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.telemetry-pop-enter-from,
.telemetry-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 740px) {
  .flight-telemetry-wrap {
    width: 100%;
  }
  .flight-telemetry {
    width: 100%;
    justify-content: center;
  }
  .flight-telemetry:not(.is-empty) {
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
  .telemetry-item strong { max-width: 100%; font-size: 11.5px; }
  .telemetry-popover {
    right: 0;
    left: 0;
    width: auto;
  }
}
</style>
