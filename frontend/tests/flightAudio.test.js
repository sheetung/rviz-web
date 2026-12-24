import assert from 'node:assert/strict'
import test from 'node:test'
import { createFlightAudio } from '../src/utils/flightAudio.js'

test('a failed audio clip advances once, superseded modes merge, and stop clears playback', async () => {
  const players = []
  const queue = createFlightAudio(() => {
    const player = {
      play() { return new Promise((_, reject) => { this.reject = reject }) },
      pause() { this.paused = true }
    }
    players.push(player)
    return player
  }, '/app/')
  for (const clip of ['armed', 'mode-0', 'mode-14', 'low-battery']) queue.announce(clip)
  assert.equal(players.length, 1)
  players[0].onerror()
  assert.equal(players[1].src, '/app/flight-audio/mode-14.wav')
  players[0].reject()
  await Promise.resolve()
  assert.equal(players.length, 2)
  players[1].onended()
  assert.equal(players[2].src, '/app/flight-audio/low-battery.wav')
  queue.announce('disarmed')
  queue.stop()
  assert.equal(players[2].paused, true)
  assert.equal(players[2].onended, null)
  players[2].reject()
  await Promise.resolve()
  assert.equal(players.length, 3)
  queue.announce('mode-2')
  players[3].reject()
  queue.announce('armed')
  await Promise.resolve()
  assert.equal(players[4].src, '/app/flight-audio/armed.wav')
  queue.stop()
})
