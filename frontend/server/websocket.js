// Vite ends the upstream writer on client close. If backpressure has paused
// reads, the peer's FIN may never be consumed. Dispose of both halves instead.
export function bindWebSocketLifetime(proxy) {
  proxy.on('proxyReqWs', (request, _incoming, client) => {
    request.once('socket', upstream => {
      if (client.destroyed) {
        upstream.destroy()
        return
      }
      const release = () => upstream.destroy()
      client.once('close', release)
      upstream.once('close', () => client.off('close', release))
    })
  })
}
