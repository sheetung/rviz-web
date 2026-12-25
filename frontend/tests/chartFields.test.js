import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultChartFields, isFieldPlottable } from '../src/utils/chartFields.js'

test('known chart fields keep the paths used by saved ROS messages', () => {
  const odom = defaultChartFields('nav_msgs/msg/Odometry')
  assert.equal(odom.length, 9)
  assert.equal(odom.find(f => f.name === 'Position X').path, 'pose.pose.position.x')
  assert.equal(defaultChartFields('sensor_msgs/msg/LaserScan')[0].path, '_computed_min_range')
  assert.equal(defaultChartFields('test_msgs/msg/Telemetry')[0].isParsing, true)
})

test('chart field classification accepts scalar values and rejects compound types', () => {
  for (const t of ['uint64', 'int8', 'float32', 'double', 'boolean', 'computed']) assert.ok(isFieldPlottable(t))
  for (const t of ['', null, 'string', 'PointCloud2', 'float64[]', 'pose', 'parsing']) assert.ok(!isFieldPlottable(t))
})
