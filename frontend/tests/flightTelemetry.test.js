import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, reactive } from 'vue'
import { flightIndicators, flightReading } from '../src/utils/flightTelemetry.js'
import { flightTopicOptions, setFlightTopic, useFlightSamples } from '../src/composables/flightTelemetryTopics.js'

const stateType = 'mavros_msgs/msg/State'
const batteryType = 'sensor_msgs/msg/BatteryState'
const state = { connected: true, armed: false, mode: 'AUTO.LOITER' }

test('ROS 1 MAVROS and PX4 DDS share the correct mode, arming state and clip', () => {
  for (const [name, id] of [['AUTO.LOITER', 4], ['AUTO.RTL', 5], ['OFFBOARD', 14], ['MANUAL', 0]]) {
    const mavros = flightReading(stateType, { ...state, mode: name })
    const px4 = flightReading('px4_msgs/msg/VehicleStatus', { nav_state_user_intention: id, nav_state: 15, arming_state: 1 })
    assert.deepEqual(mavros, px4)
    assert.equal(mavros.clip, 'mode-' + id)
    assert.equal(mavros.arming.armed, false)
  }
  assert.equal(flightReading(stateType, { ...state, armed: true }).arming.text, '已解锁')
  assert.equal(flightReading(stateType, { ...state, mode: 'OFFBOARD' }).text, '板外 Offboard 模式')
  assert.equal(flightReading(stateType, { ...state, connected: false }).arming, undefined)
  assert.equal(flightReading(stateType, { ...state, armed: undefined }).arming.armed, undefined)
  const unknown = flightReading(stateType, { ...state, mode: 'GUIDED' })
  assert.equal(unknown.text, 'GUIDED')
  assert.equal(unknown.clip, 'mode-unknown')
})

test('BatteryState and BatteryStatus distinguish low, missing and unknown readings', () => {
  for (const [fraction, tone] of [[1, 'success'], [0.4, 'warning'], [0.2, 'danger'], [0, 'danger']]) {
    const battery = flightReading(batteryType, { present: true, percentage: fraction })
    assert.deepEqual(battery, flightReading('px4_msgs/msg/BatteryStatus', { connected: true, remaining: fraction }))
    assert.equal(battery.tone, tone)
    assert.equal(battery.percent, fraction * 100)
  }
  assert.equal(flightReading(batteryType, { present: false, percentage: 0 }).text, '电池未连接')
  for (const percentage of [NaN, null, -1, 1.01, undefined]) {
    assert.equal(flightReading(batteryType, { present: true, percentage }).percent, undefined)
  }
})

test('only selected, type-compatible topics subscribe, and remapped names survive reconnect', async () => {
  const [mode, battery] = flightIndicators
  const topics = [
    { name: '/east/fcu', messageType: 'mavros_msgs/State' },
    { name: '/east/power', messageType: batteryType },
    { name: '/west/fcu', messageType: 'px4_msgs/msg/VehicleStatus' },
    { name: '/mavros/state', messageType: 'std_msgs/msg/String' }
  ]
  const active = new Map()
  const connection = reactive({
    isConnected: true,
    subscribeTopic(name, type, handler) {
      assert.ok(!active.has(name))
      active.set(name, { type, handler })
      return true
    },
    unsubscribeTopic(name, handler) {
      assert.equal(active.get(name)?.handler, handler)
      active.delete(name)
    }
  })
  const scope = effectScope()
  const samples = scope.run(() => useFlightSamples(connection))
  try {
    assert.deepEqual(flightTopicOptions(mode, topics), ['/east/fcu', '/west/fcu'])
    assert.deepEqual(flightTopicOptions(battery, topics), ['/east/power'])
    setFlightTopic(mode, '/mavros/state', topics)
    await nextTick()
    assert.equal(active.size, 0)
    setFlightTopic(mode, '/east/fcu', topics)
    await nextTick()
    assert.equal(active.size, 1)
    assert.equal(active.get('/east/fcu').type, stateType)
    active.get('/east/fcu').handler(state)
    assert.equal(samples.mode.message, state)
    connection.isConnected = false
    await nextTick()
    assert.equal(samples.mode, undefined)
    assert.equal(active.size, 0)
    connection.isConnected = true
    await nextTick()
    assert.equal(active.get('/east/fcu').type, stateType)
    setFlightTopic(mode, '/west/fcu', topics)
    setFlightTopic(battery, '/east/power', topics)
    await nextTick()
    assert.equal(active.has('/east/fcu'), false)
    assert.equal(active.get('/west/fcu').type, 'px4_msgs/msg/VehicleStatus')
    assert.equal(active.get('/east/power').type, batteryType)
    setFlightTopic(mode, '', topics)
    await nextTick()
    assert.equal(active.size, 1)
  } finally {
    scope.stop()
    setFlightTopic(battery, '', topics)
    setFlightTopic(mode, '', topics)
  }
  assert.equal(active.size, 0)
})
