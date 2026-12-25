import assert from 'node:assert/strict'
import test from 'node:test'
import {
  forgetConfig, loadStartupWorkspace, normalizeConfigName, rememberConfig, workspaceStem
} from '../src/utils/startupConfig.js'

function withStorage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    }
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return values
}

test('workspace names have one suffix and obey the file name budget', () => {
  assert.equal(normalizeConfigName(' route-1 '), 'route-1.cloudtrace')
  assert.equal(normalizeConfigName('a_b.cloudtrace'), 'a_b.cloudtrace')
  assert.equal(workspaceStem('route-1.cloudtrace'), 'route-1')
  assert.equal(normalizeConfigName('a'.repeat(85)).length, 96)
  for (const value of ['', '.cloudtrace', '../tmp', 'a b', 'a.json', 'a.rvizweb', 'a.rviz',
    'a.cloudtrace.cloudtrace', 'a'.repeat(86)]) {
    assert.throws(() => normalizeConfigName(value))
  }
})

test('first load and last workspace each read only once for both theme and settings', async t => {
  const storage = withStorage(t)
  storage.set('rvizweb.lastConfig', 'last.rvizweb')
  const requests = []
  const read = async name => {
    requests.push(name)
    return { name, config: { appearance: { theme: 'light' }, fixedFrame: 'world' } }
  }
  assert.equal((await loadStartupWorkspace(read)).data.name, 'default.cloudtrace')
  rememberConfig('bag.cloudtrace')
  const { data } = await loadStartupWorkspace(read, 'sim.cloudtrace')
  assert.equal(data.config.appearance.theme, 'light')
  assert.equal(data.config.fixedFrame, 'world')
  assert.equal(data.name, 'bag.cloudtrace')
  forgetConfig('bag.cloudtrace')
  assert.equal((await loadStartupWorkspace(read, 'sim.cloudtrace')).data.name, 'sim.cloudtrace')
  assert.deepEqual(requests, ['default.cloudtrace', 'bag.cloudtrace', 'sim.cloudtrace'])
})

test('a missing last workspace falls back once; invalid cache names never reach the API', async t => {
  withStorage(t)
  const calls = []
  const read = async name => {
    calls.push(name)
    if (name === 'gone.cloudtrace') throw { response: { status: 404 } }
    return { name }
  }
  rememberConfig('gone.cloudtrace')
  await loadStartupWorkspace(read)
  await loadStartupWorkspace(read)
  rememberConfig('../other.cloudtrace')
  await loadStartupWorkspace(read)
  assert.deepEqual(calls, ['gone.cloudtrace', 'default.cloudtrace', 'default.cloudtrace', 'default.cloudtrace'])
})

test('an unavailable startup file produces an error without re-requesting the same name', async t => {
  withStorage(t)
  rememberConfig('default.cloudtrace')
  let calls = 0
  const error = new Error('offline')
  assert.deepEqual(await loadStartupWorkspace(async () => { calls++; throw error }), { error })
  assert.equal(calls, 1)
})
