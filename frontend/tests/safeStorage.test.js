import assert from 'node:assert/strict'
import test from 'node:test'
import { forgetConfig, rememberConfig, loadStartupWorkspace } from '../src/utils/startupConfig.js'
import { safeStorage } from '../src/utils/safeStorage.js'

test('blocked browser storage does not prevent startup or telemetry initialization', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, get() { throw new Error('SecurityError') }
  })
  try {
    const { data } = await loadStartupWorkspace(async name => ({ name }), 'sim.cloudtrace')
    assert.equal(data.name, 'sim.cloudtrace')
    rememberConfig('sim.cloudtrace')
    forgetConfig('sim.cloudtrace')
    safeStorage.removeItem('test')
    const { flightTopics, flightVoiceEnabled } = await import('../src/composables/flightTelemetryTopics.js')
    assert.equal(flightTopics.mode, '')
    assert.equal(flightVoiceEnabled.value, false)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})
