import assert from 'node:assert/strict'
import test from 'node:test'

import { decodePointCloudMessage } from '../src/utils/pointCloudDecoder.js'

const pointCloudMessage = (points, overrides = {}) => {
  const pointStep = 16
  const data = new Uint8Array(points.length * pointStep)
  const view = new DataView(data.buffer)
  points.forEach(([x, y, z], index) => {
    const offset = index * pointStep
    view.setFloat32(offset, x, true)
    view.setFloat32(offset + 4, y, true)
    view.setFloat32(offset + 8, z, true)
  })
  return {
    width: points.length,
    height: 1,
    point_step: pointStep,
    row_step: points.length * pointStep,
    is_bigendian: false,
    fields: [
      { name: 'x', offset: 0, datatype: 7, count: 1 },
      { name: 'y', offset: 4, datatype: 7, count: 1 },
      { name: 'z', offset: 8, datatype: 7, count: 1 }
    ],
    data,
    data_encoding: 'binary',
    ...overrides
  }
}

test('decodes PointCloud2 bytes into a compact transferable position array', () => {
  const result = decodePointCloudMessage(pointCloudMessage([
    [1, 2, -1],
    [3, 4, 2]
  ]))

  assert.equal(result.error, '')
  assert.equal(result.pointCount, 2)
  assert.equal(result.totalPoints, 2)
  assert.deepEqual([...result.positions], [1, 2, -1, 3, 4, 2])
  assert.deepEqual(result.bounds, {
    minimum: [1, 2, -1],
    maximum: [3, 4, 2]
  })
  assert.equal('colors' in result, false)
})

test('uses aligned binary XYZ data directly without copying valid points', () => {
  const frame = new ArrayBuffer(4 + 24)
  const source = new Float32Array(frame, 4, 6)
  source.set([1, 2, 3, 4, 5, 6])
  const message = pointCloudMessage([], {
    width: 2,
    height: 1,
    point_step: 12,
    row_step: 24,
    data: new Uint8Array(frame, 4, 24),
    data_encoding: 'pointcloud-binary-v1'
  })

  const result = decodePointCloudMessage(message)

  assert.equal(result.positions.buffer, frame)
  assert.equal(result.positions.byteOffset, 4)
  assert.deepEqual([...result.positions], [1, 2, 3, 4, 5, 6])
})

test('filters invalid coordinates without leaving gaps in output arrays', () => {
  const result = decodePointCloudMessage(pointCloudMessage([
    [1, 2, 3],
    [Number.NaN, 5, 6],
    [7, 8, 9]
  ]))

  assert.equal(result.pointCount, 2)
  assert.deepEqual([...result.positions], [1, 2, 3, 7, 8, 9])
})

test('sparse decoding keeps every configured Nth point', () => {
  const points = Array.from({ length: 10 }, (_, index) => [index, index + 1, index + 2])
  const result = decodePointCloudMessage(pointCloudMessage(points), { sampleStep: 4 })

  assert.equal(result.pointCount, 3)
  assert.equal(result.totalPoints, 10)
  assert.deepEqual([...result.positions], [0, 1, 2, 4, 5, 6, 8, 9, 10])
  assert.deepEqual(result.bounds, {
    minimum: [0, 1, 2],
    maximum: [8, 9, 10]
  })
})

test('sparse decoding also applies to aligned binary XYZ transport', () => {
  const source = new Float32Array([
    0, 1, 2,
    3, 4, 5,
    6, 7, 8,
    9, 10, 11
  ])
  const message = pointCloudMessage([], {
    width: 4,
    height: 1,
    point_step: 12,
    row_step: 48,
    data: new Uint8Array(source.buffer),
    data_encoding: 'pointcloud-binary-v1'
  })

  const result = decodePointCloudMessage(message, { sampleStep: 2 })

  assert.equal(result.pointCount, 2)
  assert.equal(result.totalPoints, 4)
  assert.deepEqual([...result.positions], [0, 1, 2, 6, 7, 8])
})

test('honors organized point cloud row padding', () => {
  const pointStep = 12
  const rowStep = 32
  const data = new Uint8Array(rowStep * 2)
  const view = new DataView(data.buffer)
  const coordinates = [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
    [10, 11, 12]
  ]
  coordinates.forEach(([x, y, z], index) => {
    const row = Math.floor(index / 2)
    const column = index % 2
    const offset = row * rowStep + column * pointStep
    view.setFloat32(offset, x, true)
    view.setFloat32(offset + 4, y, true)
    view.setFloat32(offset + 8, z, true)
  })

  const result = decodePointCloudMessage(pointCloudMessage([], {
    width: 2,
    height: 2,
    point_step: pointStep,
    row_step: rowStep,
    data
  }))

  assert.equal(result.pointCount, 4)
  assert.deepEqual([...result.positions], coordinates.flat())
})

test('returns an explicit error for malformed point fields', () => {
  const result = decodePointCloudMessage(pointCloudMessage([[1, 2, 3]], {
    fields: [
      { name: 'x', offset: 20, datatype: 7 },
      { name: 'y', offset: 4, datatype: 7 },
      { name: 'z', offset: 8, datatype: 7 }
    ]
  }))

  assert.equal(result.pointCount, 0)
  assert.match(result.error, /point_step/)
})

test('accepts empty ROG-Map snapshots between valid XYZ frames', () => {
  const frame = pointCloudMessage([[1, 2, 3]])
  assert.equal(decodePointCloudMessage(frame).pointCount, 1)
  const result = decodePointCloudMessage(pointCloudMessage([], { data_encoding: 'pointcloud-binary-v1' }))
  assert.equal(result.empty, true)
  assert.equal(result.error, '')
  assert.equal(result.positions.length, 0)
  assert.equal(result.bounds, null)
  const next = decodePointCloudMessage(frame)
  assert.equal(next.pointCount, 1)
  assert.ok(!next.empty)
})

test('does not mistake corrupt point clouds or invalid coordinates for empty snapshots', () => {
  const { fields } = pointCloudMessage([])
  for (const message of [
    ...[
      { fields: [] }, { fields: fields.slice(1) }, { fields: fields.map(({ name }) => ({ name })) },
      { point_step: 0 }, { row_step: 4 }, { width: -1 }, { height: -1 },
      { data: null }, { data: new Uint8Array(1) }
    ].map(overrides => pointCloudMessage([], overrides)),
    pointCloudMessage([[1, 2, 3]], { data: new Uint8Array(15) }),
    pointCloudMessage([[1, 2, 3]], { fields: [{ ...fields[0], offset: -1 }, ...fields.slice(1)] }),
    pointCloudMessage([[Number.NaN, 1, 2]])
  ]) {
    const result = decodePointCloudMessage(message)
    assert.ok(result.error)
    assert.ok(!result.empty)
  }
})

test('packed PCL rgb/rgba uses bits rather than float arithmetic, in either byte order', () => {
  for (const is_bigendian of [false, true]) {
    for (const datatype of [5, 6, 7]) {
      for (const name of ['rgb', 'rgba']) {
        const msg = pointCloudMessage([[0, 0, 0], [0, 0, 0]], { is_bigendian })
        msg.fields.push({ name, offset: 12, datatype })
        const view = new DataView(msg.data.buffer)
        view.setUint32(12, 0xffff8040, !is_bigendian) // a NaN as FLOAT32
        view.setUint32(28, 0x40000000, !is_bigendian) // black is a real color
        const result = decodePointCloudMessage(msg)
        assert.deepEqual([...result.colors], [255, 128, 64, 255, 0, 0, 0, name === 'rgb' ? 255 : 64])
        assert.equal(!!result.hasAlpha, name === 'rgba')
      }
    }
  }
})

test('row padding, sampling, unaligned data and invalid XYZ preserve channel alignment', () => {
  const data = new Uint8Array(new ArrayBuffer(133), 1)
  const msg = pointCloudMessage([], { data, row_step: 66, point_step: 20, width: 3, height: 2, is_bigendian: true })
  msg.fields.push({ name: 'intensity', offset: 12, datatype: 7 })
  for (const [i, name] of ['r', 'g', 'b', 'a'].entries()) msg.fields.push({ name, datatype: 2, offset: 16 + i })
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  for (let i = 0; i < 6; ++i) {
    const offset = Math.floor(i / 3) * 66 + (i % 3) * 20
    view.setFloat32(offset, i === 2 ? NaN : i)
    view.setFloat32(offset + 12, i * 3.25)
    data.set([1 + i, 2 + i, 3 + i, 255], offset + 16)
  }
  const result = decodePointCloudMessage(msg, { sampleStep: 2 })
  assert.deepEqual([...result.positions], [0, 0, 0, 4, 0, 0])
  assert.deepEqual([...result.colors], [1, 2, 3, 255, 5, 6, 7, 255])
  assert.deepEqual([...result.intensities], [0, 13])
})

test('independent normalized RGB channels, invalid optional fields, reflectivity and nonfinite intensity', () => {
  const data = new Float32Array([1, 2, 3, 0, 0.5, 1, NaN])
  const msg = pointCloudMessage([], { width: 1, data, point_step: 28, row_step: 28 })
  for (const [i, name] of ['red', 'green', 'blue', 'reflectivity'].entries()) {
    msg.fields.push({ name, offset: 12 + i * 4, datatype: 7 })
  }
  msg.fields.push({ name: 'rgba', offset: 26, datatype: 6 })
  const result = decodePointCloudMessage(msg)
  assert.deepEqual([...result.colors], [0, 128, 255, 255])
  assert.deepEqual([...result.intensities], [0])
  msg.fields = msg.fields.filter(f => f.name !== 'red')
  assert.equal(decodePointCloudMessage(msg).colors, undefined)
})

test('raw byte arrays use RGB order, not the numeric packing of PCL colors', () => {
  for (const name of ['rgb', 'rgba']) {
    const msg = pointCloudMessage([[1, 2, 3]])
    msg.fields.push({ name, offset: 12, datatype: 2, count: name.length })
    msg.data.set([100, 70, 0, 30], 12)
    assert.deepEqual([...decodePointCloudMessage(msg).colors], [100, 70, 0, name === 'rgb' ? 255 : 30])
    msg.fields.at(-1).offset += 2
    assert.equal(decodePointCloudMessage(msg).colors, undefined)
  }
})
