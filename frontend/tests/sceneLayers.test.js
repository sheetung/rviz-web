import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, MeshBasicMaterial, BoxGeometry, Texture } from 'three'
import { disposeSceneObject } from '../src/scene/core/resources.js'
import { parsePgmFile, parseMapYaml } from '../src/scene/layers/mapParser.js'

const pgm = (header, pixels = []) => Uint8Array.from([...new TextEncoder().encode(header), ...pixels]).buffer

test('binary PGM preserves whitespace, zero and # as the first pixel', () => {
  for (const newline of ['\n', '\r\n']) {
    for (const first of [0, 10, 13, 32, 35]) {
      const input = pgm(['P5', '# test', '2 1', '255', ''].join(newline), [first, 255])
      const { width, height, data } = parsePgmFile(input)
      assert.equal(width, 2)
      assert.equal(height, 1)
      assert.deepEqual([...data], [first, 255])
    }
  }
})

test('plain PGM supports comments and separate dimensions', () => {
  const { data, maxVal } = parsePgmFile(pgm('P2\n2 # width\n1\n15\n3 # gray\n14'))
  assert.equal(maxVal, 15)
  assert.deepEqual([...data], [3, 14])
})

test('incomplete and unsupported PGM images fail before allocating raster data', () => {
  for (const input of [
    pgm(''), pgm('P5\n1 1\n255\n'), pgm('P5\n65536 65536\n255\n', [1]),
    pgm('P2 2 2 255 0 0'), pgm('P2 1 1 5 9'), pgm('P5 1 1 65535\n', [0, 1])
  ]) assert.throws(() => parsePgmFile(input), /PGM|P5/)
})

test('map config keeps yaw and rejects invalid geometry or thresholds', () => {
  const config = parseMapYaml('image: "test.pgm"\nresolution: 0.2\norigin: [-1, 2, 1.57]\nnegate: 1')
  assert.equal(config.image, 'test.pgm')
  assert.equal(config.resolution, 0.2)
  assert.deepEqual(config.origin, [-1, 2, 1.57])
  assert.equal(config.negate, true)
  for (const yaml of ['origin: [0, NaN, 0]', 'resolution: 0', 'free_thresh: 0.95']) {
    assert.throws(() => parseMapYaml(yaml))
  }
})

test('geometry, texture and shared materials are disposed once per subtree', () => {
  const group = new Group()
  const geometry = new BoxGeometry()
  const map = new Texture()
  const shared = new MeshBasicMaterial({ map })
  const other = new MeshBasicMaterial({ map })
  group.add(new Mesh(geometry, shared), new Mesh(geometry, [shared, other]))
  const calls = []
  for (const resource of [geometry, map, shared, other]) {
    resource.addEventListener('dispose', () => calls.push(resource))
  }
  disposeSceneObject(group)
  assert.equal(calls.length, 4)
  assert.equal(new Set(calls).size, 4)
})
