import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { PointCloudHistory } from '../src/utils/pointCloudHistory.js'

const delta = (seq, xs, sec = 0, frame = 'world') => ({
  header: { frame_id: frame, stamp: { sec, nanosec: 0 }, seq },
  height: 1,
  width: xs.length,
  point_step: 12,
  row_step: xs.length * 12,
  fields: ['x', 'y', 'z'].map((name, i) => ({ name, offset: i * 4, datatype: 7, count: 1 })),
  data: new Float32Array(xs.flatMap(x => [x, 0, 1])),
  data_encoding: 'pointcloud-binary-v1'
})
const values = geometry => [...geometry.getAttribute('position').array.subarray(0, 3 * geometry.drawRange.count)]
  .filter((_, index) => index % 3 === 0)

test('zero-stamp deltas append, ignore empty frames and restart on sequence rewind', () => {
  const g = new PointCloudHistory()
  g.append(delta(0, [1, 2]), 'world')
  g.append(delta(1, []), 'world')
  g.append(delta(2, [3]), 'world')
  assert.deepEqual(values(g), [1, 2, 3])
  assert.deepEqual(g.getAttribute('position').updateRange, { offset: 0, count: 9 })
  g.append(delta(5, [4]), 'world')
  assert.equal(g.missingFrames, 2)
  g.append(delta(0, [8]), 'world')
  assert.deepEqual(values(g), [8])
  assert.equal(g.missingFrames, 0)
  assert.equal(g.boundingBox.min.x, 8)
})

test('grows without losing points, uploads only new values and evicts the oldest on wrap', () => {
  const g = new PointCloudHistory(5000)
  g.append(delta(1, Array(4096).fill(1)), 'world')
  const first = g.getAttribute('position')
  g.append(delta(2, [2]), 'world')
  const attr = g.getAttribute('position')
  assert.notEqual(first, attr)
  assert.equal(attr.count, 5000)
  assert.equal(attr.array[0], 1)
  attr.updateRange.count = -1
  g.append(delta(3, [3, 4]), 'world')
  assert.deepEqual(attr.updateRange, { offset: 4097 * 3, count: 6 })
  g.append(delta(4, Array(904).fill(5)), 'world')
  assert.equal(g.drawRange.count, 5000)
  assert.equal(g.cursor, 3)
  assert.equal(g.overwritten, true)
  assert.deepEqual(values(g).slice(0, 4), [5, 5, 5, 1])
  assert.equal(values(g).at(-1), 5)
  g.reset()
  assert.equal(g.drawRange.count, 0)
  assert.equal(g.boundingBox.isEmpty(), true)
})

test('a single oversized frame keeps only its latest sampled points', () => {
  const g = new PointCloudHistory(3)
  g.append(delta(10, [1, 2, 3, 4, 5, 6, 7]), 'world', null, 2)
  assert.deepEqual(values(g), [3, 5, 7])
})

test('each frame is frozen in the fixed frame; missing TF and malformed data leave the map intact', () => {
  const g = new PointCloudHistory()
  const tf = { lookupTransform: (to, from, time) => new THREE.Matrix4().makeTranslation(time / 1000, 0, 0) }
  const first = delta(1, [0], 10, '/lidar')
  g.append(first, 'world', tf)
  g.append(delta(2, [1], 11, 'lidar'), 'world', tf)
  assert.deepEqual(values(g), [10, 12])
  assert.equal(first.data[0], 0)
  assert.equal(g.boundingBox.max.x, 12)
  assert.throws(() => g.append(first, 'world', { lookupTransform: () => null }), /缺少 lidar → world 的 TF/)
  assert.throws(() => g.append({ ...first, row_step: 123 }, 'world', tf), /长度/)
  assert.deepEqual(values(g), [10, 12])
  g.append(delta(3, [1], 1, 'lidar'), 'world', tf)
  assert.deepEqual(values(g), [2])
})

function coloredDelta(seq, xs, sec = 0) {
  const msg = delta(seq, xs, sec)
  msg.point_step = 20
  msg.row_step = xs.length * msg.point_step
  msg.fields.push({ name: 'rgb', datatype: 6, offset: 12 }, { name: 'intensity', datatype: 7, offset: 16 })
  msg.data = new Uint8Array(msg.row_step)
  const view = new DataView(msg.data.buffer)
  xs.forEach((x, i) => {
    view.setFloat32(i * 20, x, true)
    view.setUint32(i * 20 + 12, x << 16, true)
    view.setFloat32(i * 20 + 16, 2 * x, true)
  })
  return msg
}

test('time, RGB and intensity remain aligned on growth, wrap, oversized inserts and restart', () => {
  const g = new PointCloudHistory(5000)
  g.append(coloredDelta(0, Array(4096).fill(11)), 'world')
  g.append(coloredDelta(1, [12]), 'world')
  assert.equal(g.attributes.cloudColor.array[0], 11)
  assert.equal(g.attributes.cloudIntensity.array[4096], 24)
  assert.deepEqual(g.timeRange, [0, 1])
  g.append(coloredDelta(2, Array(904).fill(13)), 'world')
  assert.equal(g.attributes.cloudColor.array[0], 13)
  assert.equal(g.attributes.cloudTime.array[0], 2)
  assert.equal(g.attributes.cloudIntensity.array[0], 26)
  assert.equal(g.attributes.cloudIntensity.array[1], 22)
  g.append(coloredDelta(3, [15, ...Array(5000).fill(14)]), 'world')
  assert.deepEqual(g.timeRange, [3, 3])
  assert.equal(g.attributes.cloudColor.array[4], 14)
  assert.equal(g.attributes.cloudIntensity.array[1], 28)
  g.append(delta(0, [1]), 'world')
  assert.deepEqual(g.timeRange, [0, 0])
  assert.equal(g.lastColor, 0)
  assert.equal(g.lastIntensity, 0)
})

test('changes in available channels do not recolor earlier uncolored points or leak stale colors', () => {
  const g = new PointCloudHistory(4)
  g.append(delta(0, [1, 2]), 'world')
  assert.equal(g.hasAttribute('cloudColor'), false)
  assert.equal(g.hasAttribute('cloudIntensity'), false)
  g.append(coloredDelta(1, [3]), 'world')
  assert.deepEqual([...g.attributes.cloudMask.array], [0, 0, 3, 0])
  g.append(delta(2, [4, 5]), 'world')
  assert.deepEqual([...g.attributes.cloudMask.array], [0, 0, 3, 0])
  g.append(coloredDelta(3, [6]), 'world')
  assert.deepEqual([...g.attributes.cloudMask.array], [0, 3, 3, 0])
  g.append(delta(4, [7, 8, 9, 10]), 'world')
  assert.deepEqual([...g.attributes.cloudMask.array], [0, 0, 0, 0])
  assert.deepEqual(g.timeRange, [4, 4])
})

test('real epoch timestamps retain millisecond differences, clamp jitter and track the visible window', () => {
  const g = new PointCloudHistory(2)
  for (const [i, ns] of [0, 125000000, 124000000, 375000000].entries()) {
    const m = delta(i, [i], 1798000000)
    m.header.stamp.nanosec = ns
    g.append(m, 'world')
  }
  assert.deepEqual(g.timeRange, [0.125, 0.375])
  assert.equal(g.timeSource, 'seconds')
  g.append(delta(5, [5], 1797999990), 'world')
  assert.deepEqual(g.timeRange, [0, 0])
  g.reset()
  assert.equal(g.timeRange, null)
})
