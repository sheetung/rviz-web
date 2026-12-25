import * as THREE from 'three'

// Keep optional channels byte-sized where possible. A missing channel should
// not cost a full color/intensity buffer on a plain XYZ map.
const layouts = {
  position: [Float32Array, 3],
  cloudTime: [Float32Array, 1],
  cloudColor: [Uint8Array, 4, true],
  cloudIntensity: [Float32Array, 1],
  cloudMask: [Uint8Array, 1]
}

export function createCloudAttribute(name, capacity, instanced = false) {
  const [ArrayType, size, normalized = false] = layouts[name]
  const Attribute = instanced ? THREE.InstancedBufferAttribute : THREE.BufferAttribute
  return new Attribute(new ArrayType(capacity * size), size, normalized).setUsage(THREE.DynamicDrawUsage)
}

// Three r158 exposes a single contiguous dirty range. Merge all writes
// between renders, including the two halves of a wrapped ring insertion.
export function writeCloudAttribute(attribute, start, count, source) {
  const { array, itemSize, updateRange: range } = attribute
  const offset = start * itemSize
  const size = count * itemSize
  const first = Math.min(size, array.length - offset)
  if (typeof source === 'number') {
    array.fill(source, offset, offset + first)
    if (first < size) array.fill(source, 0, size - first)
  } else {
    const begin = source.length - size
    array.set(source.subarray(begin, begin + first), offset)
    if (first < size) array.set(source.subarray(begin + first), 0)
  }
  const from = first < size ? 0 : offset
  const previousEnd = range.count < 0 ? 0 : range.offset + range.count
  range.offset = range.count < 0 ? from : Math.min(from, range.offset)
  range.count = Math.max(previousEnd, offset + first) - range.offset
  attribute.needsUpdate = true
}

export function updateSnapshotChannels(object, decoded) {
  const { geometry, isInstancedMesh, userData } = object
  for (const [name, values] of [['cloudColor', decoded.colors], ['cloudIntensity', decoded.intensities]]) {
    if (!values) continue
    if (!geometry.hasAttribute(name)) {
      geometry.setAttribute(name, createCloudAttribute(name, userData.pointCapacity, isInstancedMesh))
    }
    writeCloudAttribute(geometry.getAttribute(name), 0, decoded.pointCount, values)
  }
}
