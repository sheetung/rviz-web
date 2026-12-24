import { extractChartFieldValue } from './chartTopics.js'

// One clock per topic, not per curve. Keep the first message of each time
// bucket, with its real arrival time (not the bucket boundary).
export function createChartSampler() {
  const clocks = new Map()

  const sample = (topic, message, time, series, windowSeconds, maxPoints) => {
    let clock = clocks.get(topic)
    if (!clock || time < clock.lastTime) {
      clock = { next: time, lastTime: time, since: time, count: 0, hz: null }
      clocks.set(topic, clock)
    } else {
      clock.lastTime = time
      clock.count++
      const elapsed = time - clock.since
      if (elapsed >= 1000) {
        clock.hz = 1000 * clock.count / elapsed
        clock.since = time
        clock.count = 0
      }
    }

    if (time < clock.next) return null
    const interval = windowSeconds * 1000 / maxPoints
    clock.next += (1 + Math.floor((time - clock.next) / interval)) * interval
    for (const curve of series) {
      if (curve.topic !== topic) continue
      const value = extractChartFieldValue(message, curve.fieldPath)
      if (value === null) continue
      curve.data.push({ time, value })
      if (curve.data.length > maxPoints) curve.data.splice(0, curve.data.length - maxPoints)
    }
    return { hz: clock.hz }
  }

  return { sample, forget: topic => clocks.delete(topic), reset: () => clocks.clear() }
}
