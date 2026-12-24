// Opt-in, read-only integration test. Run with Node 22+ on the Gazebo VM:
// node tests/gazeboSmoke.mjs [duration seconds] [loopback web port]
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { effectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useConnectionStore } from '../src/composables/useConnectionStore.js'
import { useRosClient } from '../src/composables/useRosClient.js'
import { createChartSampler } from '../src/utils/chartSampler.js'

const seconds = Number(process.argv[2] || 15)
const port = Number(process.argv[3] || 3000)
assert.ok(Number.isInteger(seconds) && seconds >= 5)
const base = '127.0.0.1:' + port
const metrics = async () => (await fetch('http://' + base + '/api/v2/ros/metrics')).json()
const odom = '/gazebo_test/odometry'
const cloud = '/gazebo_test/lidar_points'
const topics = {
  [odom]: 'nav_msgs/msg/Odometry', [cloud]: 'sensor_msgs/msg/PointCloud2',
  '/tf': 'tf2_msgs/msg/TFMessage', '/tf_static': 'tf2_msgs/msg/TFMessage'
}

function observer() {
  const scope = effectScope()
  setActivePinia(createPinia())
  const store = useConnectionStore()
  const ros = scope.run(useRosClient)
  store.wsUrl = 'ws://' + base + '/ws/v2/ros'
  store.reconnectInterval = 350
  const counts = Object.fromEntries(Object.keys(topics).map(topic => [topic, 0]))
  const sampler = createChartSampler()
  const curves = ['x', 'z'].map(axis => ({ topic: odom, fieldPath: 'pose.pose.position.' + axis, data: [] }))
  // Deliberately register everything BEFORE the first connection.
  for (const [topic, type] of Object.entries(topics)) {
    assert.ok(ros.subscribe(topic, type, message => {
      if (topic === cloud && !(message.data?.byteLength > 0)) return
      if (topic === odom) sampler.sample(topic, message, Date.now(), curves, 30, 300)
      counts[topic]++
    }))
  }
  return { scope, store, counts, curves }
}

const clients = []
try {
  for (let i = 0; i < 3; i++) {
    const client = observer()
    clients.push(client)
    await client.store.connect()
  }
  const start = Date.now()
  let dropped = false
  let before
  while (Date.now() - start < seconds * 1000) {
    await delay(500)
    if (!dropped && Date.now() - start > seconds * 400) {
      before = { ...clients[0].counts }
      assert.ok(before[cloud] && before['/tf_static'], JSON.stringify(before))
      clients[0].store.websocket.close(1000, 'Test recovery')
      dropped = true
    }
  }
  const stats = await metrics()
  for (const { store, counts, curves } of clients) {
    console.log(JSON.stringify({ counts, retained: curves.map(c => c.data.length) }))
    assert.ok(store.isConnected && store.capabilities.read_only)
    assert.deepEqual(new Set(store.subscribedTopics), new Set(Object.keys(topics)))
    assert.ok(counts[cloud] > seconds * 2 && counts[odom] > seconds * 5 && counts['/tf'] && counts['/tf_static'])
    assert.ok(curves[0].data.length >= Math.min(seconds, 300) && curves[0].data.length <= 300)
    assert.deepEqual(curves[0].data.map(p => p.time), curves[1].data.map(p => p.time))
  }
  for (const topic of Object.keys(topics)) {
    assert.ok(clients[0].counts[topic] > before[topic], 'Did not recover ' + topic)
    const streams = stats.streams.filter(stream => stream.topic === topic)
    assert.equal(streams.length, 1, topic)
    assert.ok(streams[0].clients >= clients.length)
    assert.equal(streams[0].conversion_errors, 0)
  }
  console.log('PASS: offline subscribe, shared DDS streams, aligned curves, reconnect and static TF replay')
} finally {
  for (const { scope, store } of clients) {
    scope.stop()
    store.disconnect()
  }
}
