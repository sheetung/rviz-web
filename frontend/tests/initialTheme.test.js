import assert from 'node:assert/strict'
import test from 'node:test'
import { initializeTheme } from '../src/utils/initialTheme.js'

for (const fallback of [undefined, 'gazebo.rvizweb']) {
  test(`theme reads ${fallback || 'default'} even with storage disabled`, async t => {
    const calls = []
    const removed = []
    const root = { dataset: {}, classList: { remove: name => removed.push(name) } }
    const globals = ['document', 'window', 'localStorage', 'fetch']
    for (const name of globals) {
      const original = Object.getOwnPropertyDescriptor(globalThis, name)
      t.after(() => {
        if (original) Object.defineProperty(globalThis, name, original)
        else delete globalThis[name]
      })
    }
    globalThis.document = { documentElement: root }
    globalThis.window = { location: { origin: 'http://localhost:3000' } }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, get() { throw new Error('Storage unavailable') }
    })
    globalThis.fetch = async url => {
      calls.push(url)
      return { ok: true, json: async () => ({ config: { appearance: { theme: 'light' } } }) }
    }
    await initializeTheme({ VITE_RVIZWEB_CONFIG: fallback })
    assert.deepEqual(calls, ['/api/v1/configs/' + (fallback || 'default.rvizweb')])
    assert.equal(root.dataset.theme, 'light')
    assert.deepEqual(removed, ['theme-loading'])
  })
}
