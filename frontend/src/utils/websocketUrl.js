// The browser always uses the web entry point, never internal service ports.
export const apiBaseUrl = '/api/v1'

export const createWebSocketUrl = location => {
  const protocol = location?.protocol === 'https:' ? 'wss:' : 'ws:'
  const authority = location?.host || location?.hostname || 'localhost'
  return `${protocol}//${authority}/ws/v2/ros`
}
