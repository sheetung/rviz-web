export const parseMapYaml = (yamlContent) => {
  const config = {
    resolution: 0.05,
    origin: [0, 0, 0],
    occupied_thresh: 0.65,
    free_thresh: 0.196,
    negate: false,
    image: null
  }

  const lines = yamlContent.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith('#') || !trimmed) continue

    const parts = trimmed.split(':')
    if (parts.length >= 2) {
      const key = parts[0].trim()
      const value = parts[1].trim()

      switch (key) {
        case 'resolution':
          config.resolution = parseFloat(value)
          break
        case 'origin':
          // 解析数组格式 [x, y, theta]
          const originMatch = value.match(/\[(.*?)\]/)
          if (originMatch) {
            config.origin = originMatch[1].split(',').map(v => parseFloat(v.trim()))
          }
          break
        case 'occupied_thresh':
          config.occupied_thresh = parseFloat(value)
          break
        case 'free_thresh':
          config.free_thresh = parseFloat(value)
          break
        case 'negate':
          config.negate = value === 'true' || value === '1'
          break
        case 'image':
          config.image = value.replace(/['"]/g, '')
          break
      }
    }
  }

  if (!(config.resolution > 0) || !Number.isFinite(config.resolution) ||
      config.origin.length !== 3 || !config.origin.every(Number.isFinite) ||
      !(config.free_thresh >= 0 && config.free_thresh < config.occupied_thresh && config.occupied_thresh <= 1)) {
    throw new Error('地图分辨率、原点或占用阈值无效')
  }
  return config
}

export const parsePgmFile = arrayBuffer => {
  const bytes = new Uint8Array(arrayBuffer)
  let offset = 0
  const space = byte => byte === 32 || (byte >= 9 && byte <= 13)
  const token = () => {
    while (offset < bytes.length) {
      if (space(bytes[offset])) offset++
      else if (bytes[offset] === 35) {
        while (offset < bytes.length && bytes[offset] !== 10 && bytes[offset] !== 13) offset++
      } else break
    }
    let result = ''
    while (offset < bytes.length && !space(bytes[offset]) && bytes[offset] !== 35) {
      if (result.length >= 16) throw new Error('PGM 数值过长')
      result += String.fromCharCode(bytes[offset++])
    }
    return result
  }
  const number = () => {
    const value = token()
    if (!/^\d+$/.test(value)) throw new Error('PGM 数据不完整或数值无效')
    return Number(value)
  }
  const format = token()
  if (format !== 'P5' && format !== 'P2') throw new Error('只支持 P5 和 P2 地图')
  const width = number()
  const height = number()
  const maxVal = number()
  const count = width * height
  if (!Number.isSafeInteger(count) || !count || !maxVal || maxVal > 255) {
    throw new Error('PGM 尺寸无效或不属于 8 位灰度图')
  }
  if (count > bytes.length - offset) throw new Error('PGM 像素数据不完整')

  let data
  if (format === 'P5') {
    // Only consume the header separator: the first pixel can itself be whitespace.
    if (!space(bytes[offset])) throw new Error('PGM 缺少头部分隔符')
    if (bytes[offset++] === 13 && bytes[offset] === 10) offset++
    data = bytes.subarray(offset, offset + count)
    if (data.length !== count) throw new Error('PGM 像素数据不完整')
  } else {
    data = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
      const value = number()
      if (value > maxVal) throw new Error('PGM 灰度值超出范围')
      data[i] = value
    }
  }
  return { width, height, maxVal, data, format }
}
