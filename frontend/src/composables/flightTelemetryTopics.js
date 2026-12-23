import { reactive, ref, watch } from 'vue'

export const flightIndicators = [
  { key: 'mode', label: '遥控器模式', type: 'px4_msgs/msg/VehicleStatus' },
  { key: 'battery', label: '电池电量', type: 'px4_msgs/msg/BatteryStatus' }
]

const storageKey = key => `rvizweb.flightTelemetry.${key}`
export const flightTopics = reactive(Object.fromEntries(flightIndicators.map(({ key }) => [
  key, localStorage.getItem(storageKey(key)) || ''
])))

for (const { key } of flightIndicators) {
  watch(() => flightTopics[key], topic => localStorage.setItem(storageKey(key), topic || ''))
}

const voiceKey = 'rvizweb.flightTelemetry.voice'
export const flightVoiceEnabled = ref(localStorage.getItem(voiceKey) === 'true')
export const flightVoiceSupported = typeof window.Audio === 'function'
watch(flightVoiceEnabled, enabled => localStorage.setItem(voiceKey, String(enabled)))
