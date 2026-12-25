import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'

import { createCloudBoxesMaterial, createCloudPointsMaterial, updateCloudColors } from '../src/utils/pointCloudMaterial.js'
import { cloudLegend, normalizeCloudColors, paletteGradient, sampledRange } from '../src/utils/pointCloudColors.js'
import { updateSnapshotChannels } from '../src/utils/pointCloudAttributes.js'
import { PointCloudHistory } from '../src/utils/pointCloudHistory.js'
import { compactDisplay, normalizePointCloudConfig } from '../src/utils/pointCloudConfig.js'

test('compact workspace round trip keeps all non-default point cloud settings', () => {
  const display = { name: '/points', messageType: 'sensor_msgs/msg/PointCloud2', visible: true }
  for (const changed of [
    {},
    { pointSize: 0.12, accumulate: true },
    { renderStyle: 'boxes', boxSize: 0.18, colorMode: 'flat', flatColor: '#ffee00' },
    { accumulate: true, colorMode: 'time', palette: 'viridis', sampleStep: 7 },
    { sparse: true, sampleStep: 2, colorMode: 'intensity', palette: 'gray' }
  ]) {
    const config = normalizePointCloudConfig(changed)
    const packed = compactDisplay({ ...display, config })
    assert.deepEqual(packed, { ...display, config: changed })
    assert.deepEqual(normalizePointCloudConfig(packed.config), config)
    assert.notEqual(packed.config, config)
  }
  const marker = { name: '/markers', messageType: 'visualization_msgs/msg/MarkerArray', config: { opacity: 0 } }
  assert.equal(compactDisplay(marker), marker)
})

test('invalid point sizes and sampling cannot break rendering', () => {
  const config = normalizePointCloudConfig({
    pointSize: -1, boxSize: 0, sampleStep: 999, renderStyle: 'bad', colorMode: 'time'
  })
  assert.deepEqual(config, normalizePointCloudConfig({ sampleStep: 32 }))
})

function snapshot(channels = {}, boxes = false) {
  const object = boxes
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(), createCloudBoxesMaterial(), 2)
    : new THREE.Points(new THREE.BufferGeometry(), createCloudPointsMaterial())
  const positions = new Float32Array([0, 1, 2, 3, 4, 6])
  const decoded = { positions, pointCount: 2, ...channels }
  object.userData = { pointCount: 2, pointCapacity: 2, decodedPointCloud: decoded }
  updateSnapshotChannels(object, decoded)
  return object
}

test('GPU materials target the actual points and instance centers with matching palette and disposal', () => {
  for (const boxes of [false, true]) {
    const object = snapshot({ colors: new Uint8Array(8), intensities: new Float32Array([0, 1]) }, boxes)
    const { material, geometry } = object
    const shader = { ...THREE.ShaderLib[boxes ? 'basic' : 'points'], uniforms: {} }
    material.onBeforeCompile(shader)
    assert.match(shader.vertexShader, /instanceMatrix\[3\].xyz/)
    assert.match(shader.vertexShader, /modelMatrix \* vec4\(cloudCenter/)
    assert.match(shader.fragmentShader, /cloudLinear\(rgba.rgb\)/)
    assert.equal(shader.fragmentShader.includes('gl_PointCoord'), !boxes)
    assert.equal(geometry.attributes.cloudColor.normalized, true)
    assert.equal(!!geometry.attributes.cloudColor.isInstancedBufferAttribute, boxes)
    assert.equal(!!geometry.attributes.cloudIntensity.isInstancedBufferAttribute, boxes)
    const lut = shader.uniforms.cloudPalette.value
    const version = lut.version
    updateCloudColors(object, { colorMode: 'height', palette: 'viridis' })
    assert.equal(lut.version, version + 1)
    assert.deepEqual([...lut.image.data.slice(0, 4)], [68, 1, 84, 255])
    assert.deepEqual([...lut.image.data.slice(-4)], [253, 231, 37, 255])
    assert.match(paletteGradient('viridis'), /#440154.*#fde725/)
    updateCloudColors(object, { colorMode: 'height', palette: 'viridis' })
    assert.equal(lut.version, version + 1)
    let disposed = false
    lut.addEventListener('dispose', () => { disposed = true })
    material.dispose()
    assert.equal(disposed, true)
  }
})

test('RGB takes precedence, including black; explicit modes are reversible without changing the source', () => {
  const colors = new Uint8Array([0, 0, 0, 255, 128, 0, 0, 127])
  const object = snapshot({ colors, hasAlpha: true, intensities: new Float32Array([5, 17]) })
  const original = object.geometry.attributes.cloudColor
  const version = original.version
  assert.equal(updateCloudColors(object).mode, 'rgb')
  assert.equal(object.material.transparent, true)
  object.matrix.makeTranslation(10, 20, 100)
  const height = updateCloudColors(object, { colorMode: 'height' })
  assert.deepEqual(height.range, [102, 106])
  assert.equal(height.palette, 'turbo')
  assert.equal(object.material.transparent, false)
  assert.equal(cloudLegend(height).left, '102 m')
  const intensity = updateCloudColors(object, { colorMode: 'intensity' })
  assert.deepEqual(intensity.range, [5, 17])
  assert.equal(intensity.palette, 'inferno')
  updateCloudColors(object, { colorMode: 'flat', flatColor: '#2d789a' })
  assert.equal(object.material.color.getHexString(), '2d789a')
  assert.equal(updateCloudColors(object).mode, 'rgb')
  assert.equal(object.geometry.attributes.cloudColor, original)
  assert.equal(original.version, version)
  assert.deepEqual(original.array, colors)
})

test('absent intensity falls back to RGB or fixed-frame height; invalid preferences stay usable', () => {
  const plain = snapshot()
  const colored = snapshot({ colors: new Uint8Array(8) })
  for (const [object, expected] of [[plain, 'height'], [colored, 'rgb']]) {
    const result = updateCloudColors(object, { colorMode: 'intensity' })
    assert.equal(result.mode, expected)
    assert.match(result.reason, /无强度/)
    assert.equal(updateCloudColors(object, { colorMode: 'time' }).mode, expected)
  }
  assert.deepEqual(normalizeCloudColors({ colorMode: 'unsafe', palette: 'toString', flatColor: 'invalid' }),
    { colorMode: 'auto', palette: 'auto', flatColor: '#168ad4' })
  assert.equal(plain.geometry.hasAttribute('cloudIntensity'), false)
  assert.equal(plain.geometry.hasAttribute('cloudColor'), false)
})

test('adaptive range suppresses sparse outliers, handles flat planes and excludes stale intensity values', () => {
  const zs = [-500, ...Array(199).fill(0), ...Array(199).fill(12), 500]
  const positions = new Float32Array(zs.flatMap(z => [0, 0, z]))
  assert.deepEqual(sampledRange(positions, zs.length, { height: true }), [0, 12])
  assert.deepEqual(sampledRange([0, 0, 9], 1, { height: true }), [8.25, 9.75])
  assert.deepEqual(sampledRange([20, 888, 40], 3, { mask: [2, 0, 3] }), [20, 40])
  assert.deepEqual(sampledRange([0.125, 0.25], 2), [0.125, 0.25])
})

test('recoloring a stopped map keeps the ring and uses visible time or frame order', () => {
  for (const timed of [false, true]) {
    const geometry = new PointCloudHistory(2)
    const object = new THREE.Points(geometry, createCloudPointsMaterial())
    for (let i = 0; i < 3; ++i) {
      geometry.append({
        points: [{ x: 1, y: 2, z: i }],
        header: { frame_id: 'world', seq: i, stamp: { sec: timed ? 100 + 4 * i : 0 } }
      }, 'world')
    }
    object.userData.pointCount = 2
    const positions = geometry.attributes.position
    const version = positions.version
    const result = updateCloudColors(object, { colorMode: 'time', accumulate: true })
    assert.deepEqual(result.range, timed ? [4, 8] : [1, 2])
    assert.equal(result.unit, timed ? 's' : '帧')
    assert.equal(result.palette, 'viridis')
    assert.equal(updateCloudColors(object).mode, 'height')
    assert.equal(geometry.attributes.position, positions)
    assert.equal(positions.version, version)
    assert.equal(geometry.drawRange.count, 2)
  }
})
