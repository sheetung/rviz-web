// Opt-in Noetic integration test. Only starts/stops private loopback fixtures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'
import { useConnectionStore } from '../src/composables/useConnectionStore.js'
import { createChartSampler } from '../src/utils/chartSampler.js'
import { decodePointCloudMessage } from '../src/utils/pointCloudDecoder.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
assert.equal(process.env.ROS_VERSION, '1', 'Source your ROS 1 setup first')

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  await new Promise(resolve => server.close(resolve))
  return port
}

async function until(ready, description) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (await ready()) return
    await delay(100)
  }
  assert.fail('Timeout waiting for ' + description)
}

const masterPort = await freePort()
const port = await freePort()
assert.notEqual(masterPort, port)
const home = await mkdtemp(join(tmpdir(), 'cloudtrace-test-'))
const env = {
  ...process.env, ROS_MASTER_URI: 'http://127.0.0.1:' + masterPort,
  ROS_IP: '127.0.0.1', ROS_HOME: home, ROS_LOG_DIR: join(home, 'log'),
  ROS_PUBLISH_TOPIC_ALLOWLIST: '', ROS_SUBSCRIBE_TOPIC_ALLOWLIST: '/v2_test/odom,/v2_test/points'
}
delete env.ROS_HOSTNAME
delete env.ROS_NAMESPACE

const children = new Set()
function launch(command, ...args) {
  const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' })
  children.add(child)
  return child
}
async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const done = once(child, 'exit')
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 4000)
    try { await done } finally { clearTimeout(timer) }
  }
  children.delete(child)
}
const startMaster = () => launch('bash', '-ec',
  'source ./start.sh; source scripts/ros-environment.sh; exec "$(ros1_python master)" scripts/ros1-master.py run')

setActivePinia(createPinia())
const store = useConnectionStore()
store.wsUrl = 'ws://127.0.0.1:' + port + '/ws/v2/ros'
store.reconnectInterval = 400
const odom = '/v2_test/odom'
const cloud = '/v2_test/points'
const sampler = createChartSampler()
const curves = ['x', 'z'].map(axis => ({ topic: odom, fieldPath: 'pose.pose.position.' + axis, data: [] }))
let frames = 0
try {
  const master = startMaster()
  const native = launch('bash', '-ec', 'source ./start.sh; run_native "$1"', 'bash', String(port))
  await until(async () => {
    const result = await fetch('http://127.0.0.1:' + port + '/api/v2/ros/health').catch(() => null)
    return result?.ok && (await result.json()).read_only
  }, 'isolated ROS 1 backend')
  const fixture = launch('backend/build/ros1/ros_fixture')
  assert.ok(store.subscribeTopic(odom, 'nav_msgs/msg/Odometry', message =>
    sampler.sample(odom, message, Date.now(), curves, 30, 300)))
  assert.ok(store.subscribeTopic(cloud, 'sensor_msgs/msg/PointCloud2', message => {
    if (decodePointCloudMessage(message).pointCount === 2) frames++
  }))
  await store.connect()
  await until(() => frames > 2 && curves[0].data.length > 2, 'first frames')
  await stop(fixture)
  await stop(master)
  await until(() => !store.isConnected, 'disconnect after Master loss')
  const previous = [frames, curves[0].data.length]
  startMaster()
  await until(() => store.isConnected && store.subscribedTopics.length === 2, 'automatic resubscription')
  assert.equal(native.exitCode, null)
  launch('backend/build/ros1/ros_fixture')
  await until(() => frames > previous[0] && curves[0].data.length > previous[1], 'new data after restart')
  assert.deepEqual(curves[0].data.map(p => p.time), curves[1].data.map(p => p.time))
  console.log('PASS: Master restart, automatic reconnect, new point clouds and aligned odometry samples')
} finally {
  store.disconnect()
  for (const child of [...children].reverse()) await stop(child)
  await rm(home, { recursive: true, force: true })
}
