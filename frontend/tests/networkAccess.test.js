import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { allowPeer, sameOrigin, webAccess } from '../server/access.js'
import { bindWebSocketLifetime } from '../server/websocket.js'

test('access modes allow loopback and only the LAN ranges in lan mode', () => {
  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    assert.equal(allowPeer(address, 'local'), true, address)
    assert.equal(allowPeer(address, 'lan'), true, address)
  }
  for (const address of ['10.0.0.1', '192.168.31.19', '172.16.0.1', '172.31.255.254', 'fd01::1', '::ffff:192.168.31.19']) {
    assert.equal(allowPeer(address, 'lan'), true, address)
    assert.equal(allowPeer(address, 'local'), false, address)
  }
  for (const address of ['172.15.0.1', '172.32.0.1', '0.0.0.0', '192.0.2.1', '8.8.8.8',
    '169.254.1.2', 'fe80::1', 'ff02::1', '::ffff:8.8.8.8', '::', 'unknown', undefined]) {
    assert.equal(allowPeer(address, 'lan'), false, String(address))
  }
})

test('HTTP requests stay on a trusted same-origin host and port', () => {
  for (const host of ['localhost:3000', '192.168.31.19:3000', '127.0.0.1:13000', '[::1]:3000']) {
    assert.ok(sameOrigin({ host }))
    assert.ok(sameOrigin({ host, origin: 'http://' + host }))
    assert.ok(!sameOrigin({ host, origin: 'http://untrusted.invalid' }))
  }
  assert.ok(!sameOrigin({ host: 'other.invalid:3000', origin: 'http://other.invalid:3000' }))
  assert.ok(!sameOrigin({ host: 'localhost:3000', origin: 'http://localhost:3001' }))
  assert.ok(!sameOrigin({ host: 'localhost', origin: 'null' }))
})

test('socket check applies before HTTP or WebSocket dispatch', () => {
  for (const hook of ['configurePreviewServer', 'configureServer']) {
    const httpServer = new EventEmitter()
    webAccess('lan')[hook]({ httpServer, middlewares: { use() {} } })
    const killed = []
    for (const remoteAddress of ['192.168.31.2', '203.0.113.2']) {
      httpServer.emit('connection', { remoteAddress, destroy: () => killed.push(remoteAddress) })
    }
    assert.deepEqual(killed, ['203.0.113.2'])
  }
})

test('proxy tears down only the paired WebSocket, including early client disconnects', () => {
  const proxy = new EventEmitter()
  bindWebSocketLifetime(proxy)
  const pair = (destroyed = false) => {
    const request = new EventEmitter()
    const client = Object.assign(new EventEmitter(), { destroyed })
    const upstream = Object.assign(new EventEmitter(), {
      destroyed: false,
      destroy() { this.destroyed = true; this.emit('close') }
    })
    proxy.emit('proxyReqWs', request, {}, client)
    request.emit('socket', upstream)
    return { client, upstream }
  }
  const a = pair()
  const b = pair()
  assert.ok(pair(true).upstream.destroyed)
  a.client.emit('close')
  assert.ok(a.upstream.destroyed)
  assert.ok(!b.upstream.destroyed)
  b.upstream.emit('close')
  assert.equal(b.client.listenerCount('close'), 0)
})
