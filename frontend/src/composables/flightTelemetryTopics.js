import { safeStorage } from '../utils/safeStorage.js'
import { reactive, ref, shallowReactive, watch } from 'vue'
import { flightIndicators } from '../utils/flightTelemetry.js'
import { normalizeRosMessageType } from '../utils/topicCompatibility.js'

export { flightIndicators }

const storageKey = key => `cloudtrace.flightTelemetry.${key}`
export const flightTopics = reactive(Object.fromEntries(flightIndicators.map(({ key }) => [
  key, safeStorage.getItem(storageKey(key)) || ''
])))

// Persist the selected type as well as the name: publishers may not be online
// at page load, and a remapped MAVROS topic need not start with /mavros.
export const flightTopicTypes = reactive(Object.fromEntries(flightIndicators.map(({ key, types }) => {
  const saved = safeStorage.getItem(storageKey(key) + '.type')
  return [key, types.includes(saved) ? saved : types[0]]
})))

export function flightTopicOptions(item, topics) {
  const matches = topics.filter(topic => item.types.includes(normalizeRosMessageType(topic.messageType)))
  return [...new Set([...matches.map(topic => topic.name), flightTopics[item.key]].filter(Boolean))]
}

export function setFlightTopic(item, name, topics) {
  const { key, types } = item
  const type = normalizeRosMessageType(topics.find(topic => topic.name === name)?.messageType)
  if (name && !types.includes(type)) return
  if (name === flightTopics[key] && type === flightTopicTypes[key]) return
  flightTopicTypes[key] = type || types[0]
  flightTopics[key] = name || ''
  safeStorage.setItem(storageKey(key), flightTopics[key])
  safeStorage.setItem(storageKey(key) + '.type', flightTopicTypes[key])
}

export function useFlightSamples(connection) {
  const samples = shallowReactive({})
  for (const { key } of flightIndicators) {
    const sources = [() => flightTopics[key], () => flightTopicTypes[key], () => connection.isConnected]
    watch(sources, ([topic, type, connected], _, onCleanup) => {
      delete samples[key]
      if (!topic || !connected) return
      const handler = message => {
        samples[key] = { type, message, receivedAt: Date.now() }
      }
      if (connection.subscribeTopic(topic, type, handler)) {
        onCleanup(() => connection.unsubscribeTopic(topic, handler))
      }
    }, { immediate: true })
  }
  return samples
}

const voiceKey = storageKey('voice')
export const flightVoiceEnabled = ref(safeStorage.getItem(voiceKey) === 'true')
export const flightVoiceSupported = typeof globalThis.Audio === 'function'
watch(flightVoiceEnabled, enabled => safeStorage.setItem(voiceKey, String(enabled)))
