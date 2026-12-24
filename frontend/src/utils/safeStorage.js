// Browsers may throw even when retrieving localStorage itself. Preferences
// are optional: denial or quota errors must not block live ROS displays.
export const safeStorage = {
  getItem(key) {
    try { return globalThis.localStorage.getItem(key) } catch { return null }
  },
  setItem(key, value) {
    try { globalThis.localStorage.setItem(key, value) } catch { /* session only */ }
  },
  removeItem(key) {
    try { globalThis.localStorage.removeItem(key) } catch { /* session only */ }
  }
}
