import assert from 'node:assert/strict'
import test from 'node:test'
import { streamRetryDelay } from '../src/utils/rtspRetry.js'

test('RTSP retries back off through short outages but have a hard stop', () => {
  for (const status of [undefined, 408, 429, 502, 503, 504]) {
    const delays = Array.from({ length: 9 }, (_, n) => streamRetryDelay(n, status))
    assert.ok(delays.every((ms, i) => ms >= (delays[i - 1] ?? 800) && ms <= 8000))
    assert.ok(delays.reduce((sum, ms) => sum + ms, 0) > 44000)
    assert.equal(streamRetryDelay(9, status), null)
  }
  assert.equal(streamRetryDelay(0), 800)
  assert.ok(streamRetryDelay(0, 429) >= 2000)
})

test('do not keep requesting invalid, denied or expired streams', () => {
  for (const status of [400, 401, 403, 404, 410]) {
    assert.equal(streamRetryDelay(0, status), null)
  }
})
