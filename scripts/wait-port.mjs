import net from 'node:net'

const port = Number(process.argv[2] || 8787)
const host = '127.0.0.1'
const deadline = Date.now() + 45_000

function canConnect() {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host }, () => {
      socket.end()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
  })
}

while (Date.now() < deadline) {
  if (await canConnect()) {
    process.exit(0)
  }
  await new Promise((resolve) => setTimeout(resolve, 250))
}

console.error(`Timeout waiting for API on ${host}:${port}`)
process.exit(1)
