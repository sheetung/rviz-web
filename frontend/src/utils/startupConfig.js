const lastConfigKey = 'rvizweb.lastConfig'

export function normalizeConfigName(name) {
  const trimmed = name?.trim() || 'default.rvizweb'
  const base = trimmed.endsWith('.rviz') ? trimmed.slice(0, -5) : trimmed
  return base.endsWith('.rvizweb') ? base : `${base}.rvizweb`
}

export function startupConfigNames(fallback) {
  const last = localStorage.getItem(lastConfigKey)
  return [...new Set([last, normalizeConfigName(fallback)].filter(Boolean))]
}

export function rememberConfig(name) {
  localStorage.setItem(lastConfigKey, name)
}

export function forgetConfig(name) {
  if (localStorage.getItem(lastConfigKey) === name) localStorage.removeItem(lastConfigKey)
}
