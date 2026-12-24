import test from 'node:test'
import assert from 'node:assert/strict'
import { apiBaseUrl, createWebSocketUrl } from '../src/utils/websocketUrl.js'

for (const [scheme, host, expected] of [
  ['http:', '192.168.1.66:3000', 'ws://192.168.1.66:3000/ws/v2/ros'],
  ['http:', 'localhost:13000', 'ws://localhost:13000/ws/v2/ros'],
  ['https:', '[::1]:443', 'wss://[::1]:443/ws/v2/ros']
]) {
  test('same origin including port: ' + host, () => {
    assert.equal(createWebSocketUrl({ protocol: scheme, host }), expected)
    assert.equal(apiBaseUrl, '/api/v1')
  })
}
