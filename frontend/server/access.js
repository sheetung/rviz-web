import { BlockList, isIP } from 'node:net'

const loopback = new BlockList()
loopback.addSubnet('127.0.0.0', 8)
loopback.addAddress('::1', 'ipv6')
const privateNetwork = new BlockList()
privateNetwork.addSubnet('10.0.0.0', 8)
privateNetwork.addSubnet('172.16.0.0', 12)
privateNetwork.addSubnet('192.168.0.0', 16)
privateNetwork.addSubnet('fc00::', 7, 'ipv6')

export function allowPeer(address, access) {
  const version = isIP(address)
  if (!version) return false
  const family = version === 6 ? 'ipv6' : 'ipv4'
  return loopback.check(address, family) || (access === 'lan' && privateNetwork.check(address, family))
}

export function sameOrigin({ host, origin }) {
  if (!host) return false
  const authority = /^(?:\[([\da-f:]+)\]|([^:]+))(?::\d{1,5})?$/i.exec(host)
  if (!authority) return false
  const name = authority[1] || authority[2]
  if (name !== 'localhost' && !isIP(name)) return false
  return origin === undefined || origin === 'http://' + host || origin === 'https://' + host
}

export function webAccess(access) {
  function configure({ httpServer, middlewares }) {
    // Check the TCP peer before HTTP parsing or WebSocket upgrades. Never
    // grant network access based on a forwarded header supplied by a client.
    httpServer?.on('connection', socket => {
      if (!allowPeer(socket.remoteAddress, access)) socket.destroy()
    })
    middlewares.use((req, res, next) => {
      if (sameOrigin(req.headers)) return next()
      res.writeHead(403).end('Forbidden')
    })
  }
  return { name: 'cloudtrace-access', configureServer: configure, configurePreviewServer: configure }
}
