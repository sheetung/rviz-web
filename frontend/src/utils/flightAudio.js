// Each clip has an independent player so that a late error or rejected
// play() from the previous clip cannot skip the next one.
export function createFlightAudio(createPlayer, baseUrl) {
  const pending = []
  let current = null

  function next() {
    if (current || !pending.length) return
    const player = createPlayer()
    current = player
    const finish = () => {
      if (current !== player) return
      detach(player)
      next()
    }
    player.onended = player.onerror = finish
    player.src = `${baseUrl}flight-audio/${pending.shift()}.wav`
    try {
      player.play().catch(finish)
    } catch {
      finish()
    }
  }

  function detach(player) {
    player.onended = player.onerror = null
    current = null
  }

  function announce(file) {
    const queuedMode = pending.findIndex(clip => clip.startsWith('mode-'))
    if (file.startsWith('mode-') && queuedMode !== -1) pending[queuedMode] = file
    else pending.push(file)
    next()
  }

  function stop() {
    pending.length = 0
    if (!current) return
    const player = current
    detach(player)
    player.pause()
  }

  return { announce, stop }
}
