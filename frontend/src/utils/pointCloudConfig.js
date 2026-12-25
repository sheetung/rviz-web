import { normalizeCloudColors } from './pointCloudColors.js'

export const cloudDefaults = Object.freeze({
  accumulate: false,
  renderStyle: 'points',
  pointSize: 0.03,
  boxSize: 0.1,
  sparse: false,
  sampleStep: 4,
  ...normalizeCloudColors()
})

const validSize = (value, fallback) =>
  Number.isFinite(value) && value >= 0.01 && value <= 1 ? value : fallback

export function normalizePointCloudConfig(config = {}) {
  const step = Number(config.sampleStep)
  return {
    ...config,
    accumulate: config.accumulate === true,
    renderStyle: config.renderStyle === 'boxes' ? 'boxes' : cloudDefaults.renderStyle,
    pointSize: validSize(config.pointSize, cloudDefaults.pointSize),
    boxSize: validSize(config.boxSize, cloudDefaults.boxSize),
    sparse: config.sparse === true,
    sampleStep: Number.isFinite(step) ? Math.max(2, Math.min(32, Math.round(step))) : cloudDefaults.sampleStep,
    ...normalizeCloudColors(config)
  }
}

// Only strip values that the same layer will restore, including inactive options.
export function compactDisplay(display) {
  if (!display.messageType.endsWith('/PointCloud2')) return display
  const config = Object.fromEntries(
    Object.entries(display.config || {}).filter(([key, value]) => value !== cloudDefaults[key])
  )
  return { ...display, config }
}
