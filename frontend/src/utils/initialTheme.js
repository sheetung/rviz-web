import { createApiBaseUrl } from './websocketUrl'
import { startupConfigNames } from './startupConfig'

const normalizeTheme = (theme) => theme === 'light' ? 'light' : 'dark'

export const initializeTheme = async () => {
  const configNames = startupConfigNames(import.meta.env.VITE_RVIZWEB_CONFIG)
  const browserLocation = typeof window === 'undefined' ? null : window.location
  const apiBaseUrl = createApiBaseUrl(
    browserLocation,
    import.meta.env.VITE_BACKEND_PUBLIC_URL
  )
  const cacheKey = name => `rvizweb-theme:${apiBaseUrl}:${name}`
  const cachedTheme = localStorage.getItem(cacheKey(configNames[0]))

  if (cachedTheme) {
    document.documentElement.dataset.theme = normalizeTheme(cachedTheme)
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 3000)

  try {
    for (const configName of configNames) {
      const response = await fetch(`${apiBaseUrl}/configs/${encodeURIComponent(configName)}`, {
        signal: controller.signal,
        credentials: 'include'
      })
      if (!response.ok && configName !== configNames.at(-1)) continue
      if (!response.ok) throw new Error(`Config request failed: ${response.status}`)
      const data = await response.json()
      const theme = normalizeTheme((data.config || data).appearance?.theme)
      document.documentElement.dataset.theme = theme
      localStorage.setItem(cacheKey(configName), theme)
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
