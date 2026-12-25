const POINT_FIELD_READERS = {
  1: (view, offset) => view.getInt8(offset),
  2: (view, offset) => view.getUint8(offset),
  3: (view, offset, littleEndian) => view.getInt16(offset, littleEndian),
  4: (view, offset, littleEndian) => view.getUint16(offset, littleEndian),
  5: (view, offset, littleEndian) => view.getInt32(offset, littleEndian),
  6: (view, offset, littleEndian) => view.getUint32(offset, littleEndian),
  7: (view, offset, littleEndian) => view.getFloat32(offset, littleEndian),
  8: (view, offset, littleEndian) => view.getFloat64(offset, littleEndian)
}

const POINT_FIELD_BYTES = {
  1: 1,
  2: 1,
  3: 2,
  4: 2,
  5: 4,
  6: 4,
  7: 4,
  8: 8
}

const normalizePointData = (message) => {
  if (message.data instanceof Uint8Array) return message.data
  if (ArrayBuffer.isView(message.data)) {
    return new Uint8Array(message.data.buffer, message.data.byteOffset, message.data.byteLength)
  }
  if (message.data instanceof ArrayBuffer) return new Uint8Array(message.data)
  if (Array.isArray(message.data)) return new Uint8Array(message.data)
  return null
}

const readField = (view, byteOffset, field, littleEndian) => {
  const reader = POINT_FIELD_READERS[field.datatype]
  if (!reader) return Number.NaN
  return reader(view, byteOffset + field.offset, littleEndian)
}

const validCoordinate = (value) => Number.isFinite(value) && Math.abs(value) < 1000

const validScalar = (field, step) =>
  Number.isInteger(field?.offset) && field.offset >= 0 &&
  Number.isInteger(field.datatype) && POINT_FIELD_BYTES[field.datatype] &&
  (field.count ?? 1) === 1 && field.offset + POINT_FIELD_BYTES[field.datatype] <= step

const byte = value => Math.min(255, Math.max(0, Math.round(value)))

// PCL often declares packed RGB as FLOAT32. Its bits (including NaN payloads)
// are the color, not the numeric floating point value.
const colorReader = (fields, view, littleEndian) => {
  const packed = [fields.get('rgba'), fields.get('rgb')].find(field =>
    field && ([5, 6, 7].includes(field.datatype) || (field.datatype === 2 && field.count >= 3)))
  if (packed?.datatype === 2) {
    return (offset, output, i) => {
      const start = offset + packed.offset
      output[i] = view.getUint8(start)
      output[i + 1] = view.getUint8(start + 1)
      output[i + 2] = view.getUint8(start + 2)
      output[i + 3] = packed.count === 4 ? view.getUint8(start + 3) : 255
    }
  }
  if (packed && [5, 6, 7].includes(packed.datatype)) {
    const alpha = packed === fields.get('rgba')
    return (offset, output, i) => {
      const bits = view.getUint32(offset + packed.offset, littleEndian)
      output[i] = (bits >>> 16) & 255
      output[i + 1] = (bits >>> 8) & 255
      output[i + 2] = bits & 255
      output[i + 3] = alpha ? bits >>> 24 : 255
    }
  }
  const channels = ['red', 'green', 'blue', 'alpha'].map(name => fields.get(name) || fields.get(name[0]))
  if (!channels[0] || !channels[1] || !channels[2]) return null
  const scales = channels.map(f => f?.datatype >= 7 ? 255 : f?.datatype === 4 ? 1 / 257 : 1)
  return (offset, output, i) => {
    for (let c = 0; c < 4; ++c) {
      output[i + c] = channels[c] ? byte(readField(view, offset, channels[c], littleEndian) * scales[c]) : 255
    }
  }
}

const normalizeSampleStep = (value) => {
  const numericValue = Number(value)
  return Math.max(1, Math.min(32, Number.isFinite(numericValue) ? Math.round(numericValue) : 1))
}

const emptyResult = (error, totalPoints = 0) => ({
  error,
  pointCount: 0,
  totalPoints,
  positions: new Float32Array(),
  bounds: null
})

const finalizeResult = (positions, pointCount, totalPoints, bounds) => ({
  error: '',
  pointCount,
  totalPoints,
  positions: positions.subarray(0, pointCount * 3),
  bounds
})

const decodeStructuredPoints = (points, sampleStep) => {
  const totalPoints = Math.min(points.length, 5000)
  const positions = new Float32Array(Math.ceil(totalPoints / sampleStep) * 3)
  const minimum = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maximum = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  let pointCount = 0

  for (let index = 0; index < totalPoints; index += sampleStep) {
    const point = points[index]
    const x = Number(point?.x ?? 0)
    const y = Number(point?.y ?? 0)
    const z = Number(point?.z ?? 0)
    if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z)) continue

    const outputOffset = pointCount * 3
    positions[outputOffset] = x
    positions[outputOffset + 1] = y
    positions[outputOffset + 2] = z
    minimum[0] = Math.min(minimum[0], x)
    minimum[1] = Math.min(minimum[1], y)
    minimum[2] = Math.min(minimum[2], z)
    maximum[0] = Math.max(maximum[0], x)
    maximum[1] = Math.max(maximum[1], y)
    maximum[2] = Math.max(maximum[2], z)
    pointCount++
  }

  if (pointCount === 0) return emptyResult('点云为空或数据格式无效', totalPoints)
  return finalizeResult(positions, pointCount, totalPoints, { minimum, maximum })
}

const compactFloat32Layout = (message, fields, data) =>
  message.data_encoding === 'pointcloud-binary-v1' &&
  message.is_bigendian !== true &&
  message.point_step === 12 &&
  message.row_step === message.width * 12 &&
  data.byteOffset % Float32Array.BYTES_PER_ELEMENT === 0 &&
  fields.every((field, index) => field.offset === index * 4 && field.datatype === 7)

const decodeCompactFloat32 = (data, totalPoints, sampleStep) => {
  const source = new Float32Array(data.buffer, data.byteOffset, totalPoints * 3)
  const minimum = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maximum = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]

  if (sampleStep > 1) {
    const positions = new Float32Array(Math.ceil(totalPoints / sampleStep) * 3)
    let pointCount = 0
    for (let index = 0; index < totalPoints; index += sampleStep) {
      const sourceOffset = index * 3
      const x = source[sourceOffset]
      const y = source[sourceOffset + 1]
      const z = source[sourceOffset + 2]
      if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z)) continue
      const outputOffset = pointCount * 3
      positions[outputOffset] = x
      positions[outputOffset + 1] = y
      positions[outputOffset + 2] = z
      minimum[0] = Math.min(minimum[0], x)
      minimum[1] = Math.min(minimum[1], y)
      minimum[2] = Math.min(minimum[2], z)
      maximum[0] = Math.max(maximum[0], x)
      maximum[1] = Math.max(maximum[1], y)
      maximum[2] = Math.max(maximum[2], z)
      pointCount++
    }
    if (pointCount === 0) return emptyResult('点云为空或数据格式无效', totalPoints)
    return finalizeResult(positions, pointCount, totalPoints, { minimum, maximum })
  }

  let allCoordinatesValid = true

  for (let offset = 0; offset < source.length; offset += 3) {
    const x = source[offset]
    const y = source[offset + 1]
    const z = source[offset + 2]
    if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z)) {
      allCoordinatesValid = false
      continue
    }
    minimum[0] = Math.min(minimum[0], x)
    minimum[1] = Math.min(minimum[1], y)
    minimum[2] = Math.min(minimum[2], z)
    maximum[0] = Math.max(maximum[0], x)
    maximum[1] = Math.max(maximum[1], y)
    maximum[2] = Math.max(maximum[2], z)
  }

  if (allCoordinatesValid) {
    return finalizeResult(source, totalPoints, totalPoints, { minimum, maximum })
  }

  const positions = new Float32Array(totalPoints * 3)
  let pointCount = 0
  for (let offset = 0; offset < source.length; offset += 3) {
    const x = source[offset]
    const y = source[offset + 1]
    const z = source[offset + 2]
    if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z)) continue
    const outputOffset = pointCount * 3
    positions[outputOffset] = x
    positions[outputOffset + 1] = y
    positions[outputOffset + 2] = z
    pointCount++
  }
  if (pointCount === 0) return emptyResult('点云为空或数据格式无效', totalPoints)
  return finalizeResult(positions, pointCount, totalPoints, { minimum, maximum })
}

export const decodePointCloudMessage = (message, options = {}) => {
  const sampleStep = normalizeSampleStep(options.sampleStep)
  if (!message || typeof message !== 'object') return emptyResult('点云消息为空')
  if (message.error) return emptyResult(String(message.error))
  if (Array.isArray(message.points)) return decodeStructuredPoints(message.points, sampleStep)
  if (!Array.isArray(message.fields) || message.data === undefined) {
    return emptyResult('点云缺少 fields 或 data')
  }

  const { width, height } = message
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 0 || height < 0) {
    return emptyResult('点云尺寸无效')
  }
  const totalPoints = width * height
  const pointStep = message.point_step
  const rowStep = message.row_step
  if (!Number.isSafeInteger(pointStep) || pointStep <= 0 ||
      !Number.isSafeInteger(rowStep) || rowStep < pointStep * width) {
    return emptyResult('点云 point_step 或 row_step 无效', totalPoints)
  }

  const data = normalizePointData(message)
  const expected = message.sampled === true ? totalPoints * pointStep : rowStep * height
  if (!data || expected !== data.byteLength) {
    return emptyResult('点云数据长度与尺寸不符', totalPoints)
  }

  const channels = new Map()
  for (const field of message.fields) {
    if (typeof field?.name !== 'string') continue
    const name = field.name.toLowerCase()
    const rgbBytes = (name === 'rgb' || name === 'rgba') && field.datatype === 2 &&
      field.count === name.length && Number.isInteger(field.offset) && field.offset >= 0 &&
      field.offset + field.count <= pointStep
    if (rgbBytes || validScalar(field, pointStep)) channels.set(name, field)
  }
  const fields = ['x', 'y', 'z'].map(name => channels.get(name))
  if (!fields.every(Boolean)) {
    return emptyResult('点云 XYZ 字段缺失、无效或超出 point_step', totalPoints)
  }
  // ROG-Map sends an empty XYZ snapshot when no voxels are occupied.
  if (totalPoints === 0) {
    return width === 0 && rowStep === 0
      ? { ...emptyResult(''), empty: true }
      : emptyResult('空点云格式无效')
  }
  const [xField, yField, zField] = fields
  if (channels.size === 3 && compactFloat32Layout(message, fields, data)) {
    return decodeCompactFloat32(data, totalPoints, sampleStep)
  }

  const capacity = Math.ceil(totalPoints / sampleStep)
  const positions = new Float32Array(capacity * 3)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const littleEndian = message.is_bigendian !== true
  const readColor = colorReader(channels, view, littleEndian)
  const colors = readColor && new Uint8Array(capacity * 4)
  let hasAlpha = false
  const intensity = channels.get('intensity') || channels.get('reflectivity')
  const intensities = intensity && new Float32Array(capacity)
  const hasRowPadding = message.sampled !== true && height > 1 && rowStep > width * pointStep
  const minimum = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maximum = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  let pointCount = 0

  for (let index = 0; index < totalPoints; index += sampleStep) {
    const byteOffset = hasRowPadding
      ? Math.floor(index / width) * rowStep + (index % width) * pointStep
      : index * pointStep

    const x = readField(view, byteOffset, xField, littleEndian)
    const y = readField(view, byteOffset, yField, littleEndian)
    const z = readField(view, byteOffset, zField, littleEndian)
    if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z)) continue

    if (readColor) {
      readColor(byteOffset, colors, pointCount * 4)
      if (colors[pointCount * 4 + 3] !== 255) hasAlpha = true
    }
    if (intensity) {
      const value = Math.fround(readField(view, byteOffset, intensity, littleEndian))
      intensities[pointCount] = Number.isFinite(value) ? value : 0
    }
    const outputOffset = pointCount * 3
    positions[outputOffset] = x
    positions[outputOffset + 1] = y
    positions[outputOffset + 2] = z
    minimum[0] = Math.min(minimum[0], x)
    minimum[1] = Math.min(minimum[1], y)
    minimum[2] = Math.min(minimum[2], z)
    maximum[0] = Math.max(maximum[0], x)
    maximum[1] = Math.max(maximum[1], y)
    maximum[2] = Math.max(maximum[2], z)
    pointCount++
  }

  if (pointCount === 0) return emptyResult('点云为空或数据格式无效', totalPoints)
  const result = finalizeResult(positions, pointCount, totalPoints, { minimum, maximum })
  if (colors) result.colors = colors.subarray(0, pointCount * 4)
  if (hasAlpha) result.hasAlpha = true
  if (intensities) result.intensities = intensities.subarray(0, pointCount)
  return result
}
