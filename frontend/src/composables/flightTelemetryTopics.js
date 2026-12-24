import { safeStorage } from '../utils/safeStorage.js'
import { reactive, ref, watch } from 'vue'

export const flightIndicators = [
  { key: 'mode', label: '遥控器模式', type: 'px4_msgs/msg/VehicleStatus' },
  { key: 'battery', label: '电池电量', type: 'px4_msgs/msg/BatteryStatus' }
]

const storageKey = key => `rvizweb.flightTelemetry.${key}`
export const flightTopics = reactive(Object.fromEntries(flightIndicators.map(({ key }) => [
  key, safeStorage.getItem(storageKey(key)) || ''
])))

for (const { key } of flightIndicators) {
  watch(() => flightTopics[key], topic => safeStorage.setItem(storageKey(key), topic || ''))
}

const voiceKey = 'rvizweb.flightTelemetry.voice'
export const flightVoiceEnabled = ref(safeStorage.getItem(voiceKey) === 'true')
export const flightVoiceSupported = typeof globalThis.Audio === 'function'
watch(flightVoiceEnabled, enabled => safeStorage.setItem(voiceKey, String(enabled)))
