import { safeStorage } from './safeStorage.js'

const ACCENT_KEY = 'cloudtrace_accent'

export const ACCENT_PRESETS = [
  { id: 'indigo', label: '靛蓝', dark: '#7c8cff', strong: '#6366f1', mid: '#6366f1', darkBtn: '#4f46e5', glow: '#a5b4fc', light: '#4f46e5', lightStrong: '#4338ca' },
  { id: 'cyan', label: '青蓝', dark: '#22d3ee', strong: '#06b6d4', mid: '#0891b2', darkBtn: '#0e7490', glow: '#67e8f9', light: '#0284c7', lightStrong: '#0369a1' },
  { id: 'emerald', label: '翠绿', dark: '#34d399', strong: '#10b981', mid: '#059669', darkBtn: '#047857', glow: '#6ee7b7', light: '#059669', lightStrong: '#047857' },
  { id: 'amber', label: '琥珀', dark: '#fbbf24', strong: '#f59e0b', mid: '#d97706', darkBtn: '#b45309', glow: '#fde68a', light: '#d97706', lightStrong: '#b45309' },
  { id: 'rose', label: '玫粉', dark: '#f472b6', strong: '#ec4899', mid: '#db2777', darkBtn: '#be185d', glow: '#f9a8d4', light: '#db2777', lightStrong: '#be185d' }
]

const hexToRgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

export function getSavedAccent() {
  const saved = safeStorage.getItem(ACCENT_KEY)
  return ACCENT_PRESETS.some(p => p.id === saved) ? saved : 'indigo'
}

export function applyAccent(accentId, theme) {
  const preset = ACCENT_PRESETS.find(p => p.id === accentId) || ACCENT_PRESETS[0]
  if (typeof document === 'undefined') return preset.id
  const root = document.documentElement
  const isLight = (theme ?? root.dataset.theme) === 'light'
  const main = isLight ? preset.light : preset.dark
  const strong = isLight ? preset.lightStrong : preset.strong
  root.style.setProperty('--accent', main)
  root.style.setProperty('--accent-strong', strong)
  root.style.setProperty('--accent-dark', isLight ? preset.lightStrong : preset.darkBtn)
  root.style.setProperty('--accent-mid', isLight ? preset.light : preset.mid)
  root.style.setProperty('--accent-glow', isLight ? preset.lightStrong : preset.glow)
  root.style.setProperty('--accent-soft', hexToRgba(main, isLight ? 0.1 : 0.15))
  root.style.setProperty('--accent-strong-20', hexToRgba(main, isLight ? 0.16 : 0.2))
  root.style.setProperty('--accent-strong-30', hexToRgba(main, isLight ? 0.24 : 0.32))
  root.style.setProperty('--accent-strong-50', hexToRgba(main, isLight ? 0.42 : 0.5))
  root.style.setProperty('--handle-hover', main)
  safeStorage.setItem(ACCENT_KEY, preset.id)
  return preset.id
}
