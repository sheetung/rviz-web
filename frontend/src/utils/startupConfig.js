import { safeStorage } from './safeStorage.js'

export const workspaceSuffix = '.cloudtrace'
export const defaultWorkspace = import.meta.env?.VITE_DEFAULT_WORKSPACE || 'default.cloudtrace'
const lastConfigKey = 'cloudtrace.lastWorkspace'

export function workspaceStem(name) {
  return name.endsWith(workspaceSuffix) ? name.slice(0, -workspaceSuffix.length) : name
}

export function normalizeConfigName(name) {
  const stem = workspaceStem(name.trim())
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(stem) || stem.length + workspaceSuffix.length > 96) {
    throw new Error('工作区名称需以字母或数字开头，只能包含英文、数字、短横线和下划线，最长 85 个字符')
  }
  return stem + workspaceSuffix
}

export function rememberConfig(name) {
  safeStorage.setItem(lastConfigKey, name)
}

export function forgetConfig(name) {
  if (safeStorage.getItem(lastConfigKey) === name) safeStorage.removeItem(lastConfigKey)
}

// The first successful response supplies both the theme and the complete workspace.
export async function loadStartupWorkspace(read, fallback = defaultWorkspace) {
  const last = safeStorage.getItem(lastConfigKey)
  if (last && last !== fallback) {
    try {
      if (normalizeConfigName(last) === last) return { data: await read(last) }
    } catch (error) {
      // Keep the user's choice on transient network errors.
      if (error.response?.status === 404) forgetConfig(last)
    }
  }
  try {
    return { data: await read(fallback) }
  } catch (error) {
    return { error }
  }
}
