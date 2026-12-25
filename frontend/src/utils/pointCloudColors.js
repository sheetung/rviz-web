// Matching, evenly spaced sRGB stops for the GPU lookup table and the legend.
export const palettes = {
  turbo: {
    label: 'Turbo',
    stops: ['#30123b', '#4145ab', '#466be3', '#4090fd', '#28bbec', '#18dbc5', '#32f298', '#61fc6c', '#91ff48', '#b9f635', '#d8e536', '#f2cc3a', '#fba539', '#fa7d20', '#ed5015', '#d73506', '#b41b01', '#940e01', '#7a0403']
  },
  rainbow: { label: '经典彩虹', stops: ['#0000ff', '#00ffff', '#00ff00', '#ffff00', '#ff0000'] },
  viridis: {
    label: 'Viridis',
    stops: ['#440154', '#482475', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725']
  },
  inferno: {
    label: 'Inferno',
    stops: ['#000004', '#160b39', '#420a68', '#6a176e', '#932667', '#bc3754', '#dd513a', '#f37819', '#fca50a', '#f6d746', '#fcffa4']
  },
  gray: { label: '灰度', stops: ['#101820', '#ffffff'] }
}

const validPalette = value => typeof value === 'string' && Object.hasOwn(palettes, value)

export const normalizeCloudColors = (config = {}) => ({
  colorMode: ['auto', 'height', 'intensity', 'flat'].includes(config.colorMode) ||
    (config.colorMode === 'time' && config.accumulate === true) ? config.colorMode : 'auto',
  palette: validPalette(config.palette) ? config.palette : 'auto',
  flatColor: typeof config.flatColor === 'string' && /^#[0-9a-f]{6}$/i.test(config.flatColor) ? config.flatColor : '#168ad4'
})

export const paletteFor = (mode, palette) => validPalette(palette)
  ? palette : mode === 'intensity' ? 'inferno' : mode === 'time' ? 'viridis' : 'turbo'

export const paletteGradient = name => `linear-gradient(90deg, ${palettes[name].stops.join(',')})`

export function cloudLegend(coloring) {
  if (!coloring) return null
  const { mode, reason, palette, range, unit } = coloring
  const label = mode === 'rgb' ? (range ? '原色 + 高度' : '原色 RGB')
    : mode === 'height' ? '高度' : mode === 'intensity' ? '反射强度'
      : mode === 'time' ? (unit === '帧' ? '帧序' : '采集时间') : '固定颜色'
  const format = value => `${Number(value.toFixed(2))}${unit ? ' ' + unit : ''}`
  return {
    label, reason, palette,
    left: range && format(range[0]),
    right: range && format(range[1])
  }
}

// Estimate the central 98% without walking an entire multi-million point map.
// Use full extrema on small samples or a sparse/constant signal.
export function sampledRange(values, count, { height = false, matrix, mask } = {}) {
  // Keep sample locations stable between appends. Pick different offsets
  // within consecutive blocks to avoid sampling just one lidar channel.
  const step = 2 ** Math.max(0, Math.ceil(Math.log2(count / 2048)))
  const size = Math.ceil(count / step)
  const samples = new Float32Array(size)
  const m = matrix?.elements
  let n = 0
  for (let k = 0; k < size; ++k) {
    const i = Math.min(count - 1, k * step + Math.floor(((k * 0.618033989) % 1) * step))
    if (!height && mask && !(mask[i] & 2)) continue
    const j = 3 * i
    const value = !height ? values[i] : m
      ? values[j] * m[2] + values[j + 1] * m[6] + values[j + 2] * m[10] + m[14]
      : values[j + 2]
    if (Number.isFinite(value)) samples[n++] = value
  }
  if (!n) return height ? [-1, 1] : [0, 1]
  const sorted = samples.subarray(0, n).sort()
  const tail = Math.floor(n * 0.01)
  let low = sorted[tail]
  let high = sorted[n - 1 - tail]
  if (high === low) {
    low = sorted[0]
    high = sorted[n - 1]
  }
  const center = (low + high) / 2
  const radius = Math.max(height ? 0.75 : high === low ? 0.5 : 0, (high - low) / 2)
  return [center - radius, center + radius]
}

export function cloudColorSource(object, config) {
  const { geometry: g, userData: { decodedPointCloud: decoded } } = object
  const start = g.written - g.drawRange.count
  const hasColor = decoded ? !!decoded.colors : g.lastColor > start
  const hasAlpha = decoded ? !!decoded.hasAlpha : g.lastAlpha > start
  const hasPlain = decoded ? !hasColor : g.lastPlain > start
  const hasIntensity = decoded ? !!decoded.intensities : g.lastIntensity > start
  const { colorMode, palette, flatColor } = normalizeCloudColors(config)
  let mode = colorMode
  let reason = ''
  if (mode === 'auto') mode = hasColor ? 'rgb' : 'height'
  if (mode === 'intensity' && !hasIntensity) {
    mode = hasColor ? 'rgb' : 'height'
    reason = '无强度字段'
  }
  return {
    mode, hasAlpha: mode === 'rgb' && hasAlpha,
    mixed: mode === 'rgb' && hasPlain, reason, flatColor,
    palette: paletteFor(mode, palette)
  }
}
