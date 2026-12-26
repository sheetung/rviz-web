// Exercise the real component templates, Vue scopes, worker and WebGL renderer.
// Only the ROS boundary, settings I/O and video transport are substituted.
import { createApp, h, nextTick, ref } from 'vue'
import { Scene } from 'three'
import { createPinia } from 'pinia'
import { useConnectionStore } from '../src/composables/useConnectionStore'
import { videoApi } from '../src/services/api'
import ChartPanel from '../src/components/panels/ChartPanel.vue'
import ExpectedGoalPanel from '../src/components/panels/ExpectedGoalPanel.vue'
import PosePanel from '../src/components/panels/PosePanel.vue'
import MainLayout from '../src/components/layout/MainLayout.vue'
import '../src/App.vue'

const check = (ok, message) => {
  if (!ok) throw new Error(message)
}

async function until(condition, label) {
  const deadline = performance.now() + 8000
  while (!condition()) {
    check(performance.now() < deadline, 'Timed out: ' + label)
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}

function mount(component) {
  const app = createApp(component)
  const pinia = createPinia()
  app.use(pinia)
  const store = useConnectionStore(pinia)
  const handlers = new Map()
  store.subscribeTopic = (topic, type, callback, options) => {
    check(!handlers.has(topic), 'Duplicate subscription: ' + topic)
    handlers.set(topic, { callback, options })
    return true
  }
  store.unsubscribeTopic = (topic, callback) => {
    check(handlers.get(topic)?.callback === callback, 'Unexpected unsubscribe: ' + topic)
    handlers.delete(topic)
  }
  const vm = app.mount('#root')
  return { app, vm, handlers, store }
}

async function chartLifecycle() {
  const active = ref(true)
  const chart = ref(null)
  const { app, handlers, store } = mount(() => h(ChartPanel, { ref: chart, active: active.value }))
  try {
    await nextTick()
    const vm = chart.value
    const topic = '/test/velocity'
    for (const path of ['x', 'y']) vm.addDataSeries(topic, { path, name: path }, 'geometry_msgs/msg/Vector3')
    handlers.get(topic).callback({ x: 3, y: 4 })
    const [x, y] = vm.dataSeries
    check(x.data[0].value === 3 && y.data[0].value === 4 && x.data[0].time === y.data[0].time, 'Unaligned curves')
    active.value = false
    await nextTick()
    check(!handlers.size && x.data.length === 1, 'Closed chart must release subscriptions but retain history')
    active.value = true
    await nextTick()
    vm.removeDataSeries(x.id)
    check(handlers.has(topic), 'Removing one field must retain the other')
    vm.removeDataSeries(y.id)
    check(!handlers.size, 'Last field must release subscription')
    store.getTopics = async () => [{ name: '/test/debug', message_type: 'test_msgs/msg/Telemetry' }]
    store.getTopicFrequencies = async () => ({})
    store.isConnected = true
    await nextTick()
    vm.expandTopic({ value: '/test/debug', messageType: 'test_msgs/msg/Telemetry' })
    check(handlers.has('/test/debug'), 'Custom field discovery did not start')
    handlers.get('/test/debug').callback({ state: { voltage: 23.5 } })
    check(!handlers.has('/test/debug') && vm.getTopicFields({ value: '/test/debug' })[0].path === 'state.voltage',
      'Field discovery must release its temporary subscription')
    vm.expandTopic({ value: '/test/pending', messageType: 'test_msgs/msg/Telemetry' })
    check(handlers.has('/test/pending'), 'Expected active discovery before unmount')
  } finally {
    app.unmount()
  }
  check(!handlers.size, 'Field discovery leaked on unmount')
}

const cloud = () => ({
  header: { frame_id: 'map', stamp: { sec: 1, nanosec: 0 } },
  width: 2, height: 1, point_step: 12, row_step: 24,
  fields: ['x', 'y', 'z'].map((name, i) => ({ name, offset: i * 4, datatype: 7, count: 1 })),
  data: new Uint8Array(new Float32Array([1, 2, 3, 4, 5, 6]).buffer)
})

async function layerLifecycle(scene, status) {
  const camera = scene.getCameraState()
  scene.setViewPreset('top')
  check(scene.getCameraState().projection === 'orthographic', 'Top camera')
  scene.applyCameraState(camera)
  check(scene.getCameraState().projection === camera.projection, 'Camera restore')
  const header = { frame_id: 'map' }
  const point = x => ({ x, y: 0, z: 1 })
  const pose = x => ({ position: point(x), orientation: { x: 0, y: 0, z: 0, w: 1 } })
  const marker = { header, ns: 'test', id: 1, action: 0, type: 1, pose: pose(1), scale: point(1) }
  const objects = new Map()
  const add = Scene.prototype.add
  Scene.prototype.add = function (object, ...rest) {
    if (object.userData.topic && !object.isLineSegments) objects.set(object.userData.topic, object)
    return add.call(this, object, ...rest)
  }
  try {
    const send = markers => scene.updateVisualization('/markers', 'visualization_msgs/msg/MarkerArray', { markers })
    send([marker, { ...marker, id: 2 }])
    const group = objects.get('/markers')
    check(group.children.length === 2 && !status.get('/markers').error, 'Marker insertion')
    let disposed = 0
    group.children[0].geometry.addEventListener('dispose', () => disposed++)
    send([marker, { ...marker, id: 2, action: 2 }])
    check(group.children.length === 1 && disposed === 1, 'Marker replacement and release')
    send([{ ...marker, action: 3 }])
    check(!group.children.length, 'Marker DELETEALL')
    scene.updateVisualization('/path', 'nav_msgs/msg/Path', {
      header, poses: [1, 2].map(x => ({ pose: pose(x) }))
    })
    check(objects.get('/path').geometry.attributes.position.count === 2, 'Path points')
    scene.updateVisualization('/scan', 'sensor_msgs/msg/LaserScan', {
      header, angle_min: 0, angle_max: Math.PI, angle_increment: Math.PI / 2,
      range_min: 0.1, range_max: 10, ranges: [1, null, 2]
    })
    const rays = objects.get('/scan').getObjectByProperty('isPoints', true).geometry.attributes.position
    check(rays.count === 2 && Math.abs(rays.getX(1) + 2) < 0.001, 'Invalid scan ray changed angle')
    scene.updateVisualization('/scan', 'sensor_msgs/LaserScan', {
      header: { frame_id: 'scanner' }, angle_min: 0, angle_increment: 1, ranges: [1]
    })
    const scan = objects.get('/scan')
    const lines = scan.getObjectByProperty('isLineSegments', true)
    check(!scan.visible && lines?.parent === scan && status.get('/scan').error.includes('scanner'), 'Orphan scan rays')
    let released = false
    lines.geometry.addEventListener('dispose', () => { released = true })
    scene.removeVisualization('/scan')
    check(released, 'Scan ray geometry was not released')

    const yaml = new File(['origin: [1, 2, ' + Math.PI / 2 + ']\nresolution: 1'], 'test.yaml')
    const pgm = new File(['P5\n2 1\n255\n', new Uint8Array([0, 255])], 'test.pgm')
    let finish
    const delayed = scene.loadMapFile({ name: 'old.pgm', arrayBuffer: () => new Promise(resolve => { finish = resolve }) })
    await scene.loadMapFiles(yaml, pgm)
    const map = objects.get('loaded_map')
    check(Math.abs(map.position.x - 0.5) < 1e-6 && map.position.y === 3 && map.position.z === 0, 'Wrong map origin/yaw')
    const pixels = map.material.map.image.getContext('2d').getImageData(0, 0, 2, 1).data
    check(pixels[0] === 0 && pixels[3] === 255 && pixels[4] === 255 && pixels[7] === 50, 'Wrong occupancy')
    finish(await pgm.arrayBuffer())
    await delayed
    check(map.parent && objects.get('loaded_map') === map, 'A stale read replaced the latest map')
    scene.applyCameraState(camera)
    scene.updateVisualization('/path', 'nav_msgs/msg/Path', { header: { frame_id: 'unknown' }, poses: [] })
    check(!objects.get('/path').visible && status.get('/path').error.includes('unknown'), 'Missing TF must hide path')
    for (const [name, object] of objects) {
      scene.removeVisualization(name)
      check(!object.parent, 'Detached layer: ' + name)
    }
  } finally {
    Scene.prototype.add = add
  }
}

async function poseSourceChanges() {
  const topic = ref('/test/a')
  const current = ref(null)
  const goal = ref({ x: 8, y: -3, z: 0, yaw: 90 })
  const message = x => ({ pose: { pose: {
    position: { x, y: 2, z: 3 }, orientation: { x: 0, y: 0, z: 0, w: 1 }
  } } })
  const { app, handlers, store } = mount(() => [
    h(PosePanel, { currentOdomTopic: topic.value, onPoseUpdate: pose => { current.value = pose } }),
    h(ExpectedGoalPanel, {
      currentPose: current.value, goal: goal.value, onGoalUpdate: next => { goal.value = next }
    })
  ])
  try {
    store.isConnected = true
    await nextTick()
    const fill = document.querySelector('.goal-quick-links button')
    const old = handlers.get('/test/a').callback
    old(message(1))
    await nextTick()
    check(!fill.disabled && current.value.x === 1, 'First odometry sample unavailable')
    topic.value = '/test/b'
    await nextTick()
    check(!handlers.has('/test/a') && fill.disabled && !current.value, 'Old pose survived topic change')
    old(message(9))
    const next = handlers.get('/test/b').callback
    next(message(null))
    await nextTick()
    fill.click()
    check(fill.disabled && goal.value.x === 8, 'Stale or malformed pose replaced the manual goal')
    next(message(2))
    await nextTick()
    fill.click()
    check(goal.value.x === 2 && goal.value.yaw === 0, 'First valid sample from new topic was throttled')
    topic.value = '/test/a'
    await nextTick()
    old(message(11))
    await nextTick()
    check(fill.disabled, 'Re-selecting a topic accepted an obsolete callback')
    handlers.get('/test/a').callback(message(3))
    await nextTick()
    store.isConnected = false
    await nextTick()
    check(fill.disabled && !handlers.size, 'Disconnect retained a pose or subscription')
    store.isConnected = true
    await nextTick()
    check(fill.disabled, 'Reconnecting reused a previous pose')
    handlers.get('/test/a').callback(message(4))
    await nextTick()
    check(!fill.disabled, 'Fresh pose missing after reconnect')
    topic.value = ''
    await nextTick()
    check(fill.disabled && !handlers.size, 'Clearing odometry retained a pose or subscription')
  } finally {
    app.unmount()
  }
}

async function zeroGoalAltitude(vm, store) {
  const scene = vm.scene3dRef
  store.capabilities = { read_only: false }
  const goal = { topic: '/test/goal', x: 2, y: 1, z: 0, yaw: -42.5 }
  vm.onSettingsUpdate({ type: 'goal', goal })
  await nextTick()
  const container = document.querySelector('.scene3d-container')
  container.focus()
  container.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
  await nextTick()
  check(vm.activeSceneTool === '2d_goal' && scene.goalAltitude === 0, 'Shortcut lost zero workspace altitude')
  vm.activateSceneTool('move')
  vm.onGoalUpdate({ ...goal, z: 2 })
  await nextTick()
  check(scene.goalAltitude === 2, 'Manual altitude did not reach the scene')
  vm.onGoalPreview(goal)
  check(scene.goalAltitude === 0 && scene.hasGoalPreview, 'Preview discarded zero altitude')
  await nextTick()
  vm.activateSceneTool('2d_goal')
  check(scene.goalAltitude === 0, 'Canvas picker replaced zero altitude')
  scene.stepGoalAltitude(0.5)
  await nextTick()
  check(vm.settingsSnapshot.goal.z === 0.5, 'Canvas step did not update the goal')
  scene.stepGoalAltitude(-0.5)
  await nextTick()
  check(vm.settingsSnapshot.goal.z === 0, 'Canvas step could not return to zero')
  scene.clearGoalPreview()
  vm.activateSceneTool('move')
  store.capabilities = null
}

async function workbench() {
  const none = () => null
  const { app, vm, handlers, store } = mount({
    ...MainLayout,
    components: { ...MainLayout.components, AsyncSettingsPanel: none, RtspVideoOverlay: none }
  })
  const topic = '/test/points'
  const display = { name: topic, messageType: 'sensor_msgs/msg/PointCloud2', config: { accumulate: true } }
  const released = []
  const api = { ...videoApi }
  const NativeWorker = window.Worker
  const workers = new Set()
  window.Worker = class extends NativeWorker {
    constructor(...args) { super(...args); workers.add(this) }
    terminate() { workers.delete(this); super.terminate() }
  }
  try {
    await until(() => vm.scene3dRef?.getCameraState(), 'WebGL scene')
    const status = new Map()
    const panel = vm.topicConfigRef
    const original = panel.setDisplayStatus
    panel.setDisplayStatus = (name, error, notice, count, colors) => {
      status.set(name, { error, count })
      original(name, error, notice, count, colors)
    }
    await layerLifecycle(vm.scene3dRef, status)
    await zeroGoalAltitude(vm, store)
    vm.onFollowFrameChange('body')
    vm.resetSceneCamera()
    check(vm.settingsSnapshot.followFrame === '' && vm.scene3dRef.getCameraState().projection === 'perspective', 'Camera reset')
    vm.onDisplayConfigApply([{ ...display, visible: false }, display])
    check(panel.getDisplays().length === 1 && panel.getDisplays()[0].config.accumulate, 'Duplicate workspace topics')
    const stream = handlers.get(topic)
    check(stream.options.incremental, 'Missing incremental subscription')
    stream.callback(cloud())
    stream.callback(cloud())
    check(status.get(topic)?.count === 4, 'Incremental frames were dropped')
    vm.onFixedFrameChange('world')
    check(status.get(topic)?.count === 0, 'Stale points after frame change')
    vm.onFixedFrameChange('map')
    vm.onDisplayTopicChange({ action: 'update', display: { ...display, config: { accumulate: false } } })
    check(!handlers.get(topic).options.incremental, 'Snapshot mode needs a new reader')
    const stale = cloud()
    stream.callback(stale)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    check(stale.data.byteLength && !workers.size && status.get(topic)?.count === 0, 'Stale callback reached a new subscription')
    // Clear before the scheduled decoder starts, including an as yet undrawn topic.
    const queued = cloud()
    handlers.get(topic).callback(queued)
    vm.scene3dRef.clearAllVisualizations()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    check(queued.data.byteLength && !workers.size, 'Cleared cloud still started a worker')
    handlers.get(topic).callback(cloud())
    await until(() => status.get(topic)?.count === 2, 'Worker snapshot')
    check(workers.size === 1, 'Expected one cloud worker')
    vm.onDisplayConfigApply([])
    check(!handlers.has(topic) && !panel.getDisplays().length, 'Display removal did not unsubscribe')
    store.getTopics = async () => [{ name: topic, message_type: display.messageType }]
    store.isConnected = true
    vm.onDisplayConfigApply([{ ...display, visible: false }])
    await nextTick()
    check(!handlers.has(topic), 'Hidden cloud should not be subscribed')
    document.querySelector('.display-actions button').click()
    await until(() => document.querySelector('.topic-choice'), 'Add by topic')
    document.querySelector('.topic-choice').click()
    await nextTick()
    document.querySelector('.el-dialog__footer .el-button--primary').click()
    await until(() => handlers.get(topic)?.options.incremental, 'Re-adding a hidden display must subscribe')
    check(panel.getDisplays().length === 1, 'Duplicate display after re-adding')
    const second = '/test/second'
    store.getTopics = async () => [
      { name: topic, message_type: display.messageType },
      { name: second, message_type: display.messageType },
      { name: '/other/type', message_type: 'nav_msgs/msg/Path' }
    ]
    const duplicate = document.querySelectorAll('.display-actions button')[1]
    duplicate.click()
    await until(() => document.querySelector('.copy-source'), 'Copy target dialog')
    check(panel.getDisplays().length === 1 && handlers.has(topic), 'Copy mutated the source before confirmation')
    document.querySelector('.el-dialog__footer button').click()
    await nextTick()
    check(panel.getDisplays().length === 1 && handlers.has(topic), 'Cancelled copy mutated the source')
    duplicate.click()
    await until(() => document.querySelector('.copy-source'), 'Reopen copy dialog')
    document.querySelector('.display-create-dialog .el-select__wrapper').click()
    await until(() => [...document.querySelectorAll('.el-select-dropdown__item')].some(
      item => item.textContent.includes(second) && item.getClientRects().length), 'Compatible copy target')
    const targets = [...document.querySelectorAll('.el-select-dropdown__item')].filter(item => item.getClientRects().length)
    check(targets.length === 1 && targets[0].textContent.includes(second), 'Copy offered existing or incompatible topic')
    targets[0].click()
    await nextTick()
    document.querySelector('.el-dialog__footer .el-button--primary').click()
    await until(() => handlers.get(second)?.options.incremental, 'Copy did not keep source display style')
    check(panel.getDisplays().length === 2 && handlers.has(topic), 'Copy dropped original display')
    document.querySelectorAll('.visibility-button')[1].click()
    await nextTick()
    check(handlers.has(topic) && !handlers.has(second), 'Hiding copied display unsubscribed its source')
    vm.onSettingsUpdate({ type: 'layout', sceneWidth: 64, collapsedPanels: { chart: false } })
    vm.captureSceneState()
    check(vm.sceneWidth === 64 && vm.showChartDock, 'Workspace layout restoration')
    let finish
    videoApi.createSession = () => new Promise(resolve => { finish = resolve })
    videoApi.deleteSession = async id => { released.push(id) }
    const pending = vm.connectRtspVideo('rtsp://camera.invalid/live')
    vm.disconnectRtspVideo()
    finish({ session_id: 'stale' })
    check(!(await pending) && !vm.showRtspVideo && released[0] === 'stale', 'Late video session was retained')
    videoApi.createSession = async () => ({ session_id: 'valid' })
    await vm.connectRtspVideo('rtsp://camera.invalid/live?token=private', { notifySuccess: false })
    check(vm.showRtspVideo && !JSON.stringify(vm.settingsSnapshot.video).includes('private'), 'RTSP snapshot leaked credentials')
  } finally {
    app.unmount()
    window.Worker = NativeWorker
    Object.assign(videoApi, api)
  }
  check(!workers.size && !handlers.size && released.join() === 'stale,valid', 'Leaked worker, ROS or RTSP session')
}

async function expectedGoalManualInput() {
  const goal = ref({ topic: '/goal_pose', x: 1, y: -1.5, z: 2.4, yaw: 90 })
  const currentPose = ref({ x: 0, y: 0, z: 1.5, yaw: 0 })
  const updates = []
  const published = []
  const { app } = mount(() => h(ExpectedGoalPanel, {
    goal: goal.value,
    currentPose: currentPose.value,
    availableGoalTopics: [{ name: '/goal_pose', message_type: 'geometry_msgs/msg/PoseStamped' }],
    onGoalUpdate: next => {
      updates.push(next)
      goal.value = next
    },
    onGoalPublish: next => published.push(next)
  }))
  try {
    await nextTick()
    const [xInput] = document.querySelectorAll('.axis-input')
    const yawInput = document.querySelector('.yaw-input')
    check(xInput && yawInput, 'Expected goal inputs missing')

    const typeStep = async (el, val, poseX) => {
      el.value = val
      el.dispatchEvent(new Event('input', { bubbles: true }))
      currentPose.value = { x: poseX, y: poseX * 0.5, z: 1.5 + poseX * 0.01, yaw: poseX }
      await nextTick()
      check(el.value === val, `Live pose update overwrote typed value: expected "${val}", got "${el.value}"`)
    }

    xInput.focus()
    xInput.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    for (const [idx, step] of ['', '-', '-2', '-2.', '-2.5'].entries()) {
      await typeStep(xInput, step, idx + 1)
    }
    check(goal.value.x === -2.5, `Expected live goal.x = -2.5, got ${goal.value.x}`)

    const plusBtns = document.querySelectorAll('.axis-card.axis-x .step-btn')
    plusBtns[1].click()
    await nextTick()
    check(goal.value.x === -2 && xInput.value === '-2', `Expected stepper +0.5 -> -2, got goal=${goal.value.x}, input="${xInput.value}"`)

    xInput.dispatchEvent(new FocusEvent('blur'))
    await nextTick()

    yawInput.focus()
    yawInput.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    for (const [idx, step] of ['', '-', '-45'].entries()) {
      await typeStep(yawInput, step, 10 + idx)
    }
    const publishBtn = [...document.querySelectorAll('.goal-actions button')].find(btn => btn.textContent.includes('发布目标'))
    check(publishBtn, 'Publish button missing')
    publishBtn.click()
    await nextTick()
    check(published.length === 1 && published[0].x === -2 && published[0].yaw === -45,
      `Unexpected published goal: ${JSON.stringify(published)}`)
  } finally {
    app.unmount()
  }
}

export async function run() {
  await chartLifecycle()
  await expectedGoalManualInput()
  await poseSourceChanges()
  await workbench()
  return ['chart subscriptions', 'field discovery', 'expected goal manual input', 'pose source changes', 'zero goal altitude', 'camera', 'marker disposal', 'path TF', 'laser scan TF', 'rotated map', 'stale map and subscription callbacks', 'display snapshot', 'independent duplicate', 'point history', 'worker teardown', 'RTSP races']
}
