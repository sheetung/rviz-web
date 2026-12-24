import test from 'node:test'
import assert from 'node:assert/strict'
import { createChartSampler } from '../src/utils/chartSampler.js'

const series = () => ['x', 'z'].map(axis => ({
  topic: '/odom', fieldPath: 'position.' + axis, data: []
}))

for (const hz of [5, 20, 40, 45, 100]) {
  test(`keeps odometry curves in sync at ${hz} Hz without changing timestamps`, () => {
    const sampler = createChartSampler()
    const curves = series()
    let measured
    for (let i = 0; i < hz * 10; i++) {
      const t = Math.round(i * 1000 / hz)
      const result = sampler.sample('/odom', { position: { x: i, z: -i } }, t, curves, 30, 300)
      if (result) measured = result.hz
    }
    assert.equal(measured, hz)
    assert.equal(curves[0].data.length, Math.min(100, hz * 10))
    assert.deepEqual(curves[0].data.map(({ time, value }) => ({ time, value: -value })), curves[1].data)
    for (const { time, value } of curves[0].data) assert.equal(time, Math.round(value * 1000 / hz))
  })
}

test('independent topics, missing fields, pauses, bounded buffers and re-subscription', () => {
  const sampler = createChartSampler()
  const curves = [...series(), { topic: '/b', fieldPath: 'position.x', data: [] }]
  const send = (t, x, topic = '/odom') => sampler.sample(topic, { position: { x } }, t, curves, 1, 2)
  send(0, 1)
  send(2, 2)
  send(2, 3, '/b')
  send(7500, 4)
  send(8000, 5)
  assert.deepEqual(curves.map(c => c.data.map(p => p.value)), [[4, 5], [], [3]])
  sampler.forget('/odom')
  send(8001, 6)
  assert.equal(curves[0].data.at(-1).value, 6)
  sampler.reset()
  send(8002, 7)
  assert.equal(curves[0].data.at(-1).time, 8002)
})
