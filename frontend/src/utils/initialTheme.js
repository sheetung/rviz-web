import { safeStorage } from './safeStorage.js'
import { apiBaseUrl } from './websocketUrl.js'
import { startupConfigNames } from './startupConfig.js'
const normalizeTheme = (theme) => theme === 'light' ? 'light' : 'dark'

export const initializeTheme = async (env = import.meta.env ?? {}) => {
  const configNames = startupConfigNames(env.VITE_RVIZWEB_CONFIG)
  const cacheKey = name => `rvizweb-theme:${apiBaseUrl}:${name}`
  const cachedTheme = safeStorage.getItem(cacheKey(configNames[0]))

  if (cachedTheme) {
    document.documentElement.dataset.theme = normalizeTheme(cachedTheme)
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 3000)

  try {
    for (const configName of configNames) {
      const response = await fetch(`${apiBaseUrl}/configs/${encodeURIComponent(configName)}`, {
        signal: controller.signal,
        credentials: 'same-origin'
      })
      if (!response.ok && configName !== configNames.at(-1)) continue
      if (!response.ok) throw new Error(`Config request failed: ${response.status}`)
      const data = await response.json()
      const theme = normalizeTheme((data.config || data).appearance?.theme)
      document.documentElement.dataset.theme = theme
      safeStorage.setItem(cacheKey(configName), theme)
      break
    }
  } catch (error) {
    if (!cachedTheme) document.documentElement.dataset.theme = 'dark'
    console.warn('Failed to initialize theme from startup config:', error)
  } finally {
    clearTimeout(timeoutId)
    document.documentElement.classList.remove('theme-loading')
  }
}
