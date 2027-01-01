import express from 'express'
import { createServer } from 'node:http'
import { randomInt, randomUUID } from 'node:crypto'
import { Server } from 'socket.io'
import { pathToFileURL } from 'node:url'
import { Game, player, check } from './game.js'
import { minPlayers, maxPlayers } from './rules.js'
import { useDaily, dailyAccess, closeDaily } from './daily.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
const iceServers = JSON.parse(
  process.env.ICE_SERVERS || '[{"urls":"stun:stun.l.google.com:19302"}]',
)
const playing = (g) => !['lobby', 'end'].includes(g.phase)

export function createApp() {
  const app = express()
  const server = createServer(app)
  const io = new Server(server, { maxHttpBufferSize: 32768 })
  const games = new Map()
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(self)')
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.get('/health', (_req, res) => res.send('OK'))
  app.use(express.static('dist'))

  function send(g) {
    if (g.phase !== 'day' && g.conference) closeDaily(g)
    for (const p of g.humans) {
      p.socket.emit('state', {
        ...g.view(p),
        serverTime: Date.now(),
        provider: useDaily ? 'Daily' : 'WebRTC',
      })
    }
  }
  function unseat(g, p, manual = false) {
    p.online = p.voice = p.mic = false
    p.gone = Date.now()
    if (p.socket) p.socket.data.seat = null
    p.socket = null
    if (manual) {
      p.token = null
      if (!playing(g)) g.players = g.players.filter((x) => x !== p)
      else p.bot = true
    }
    if (g.host === p.id && g.humans.length) g.host = g.humans[0].id
    if (manual && !g.humans.length) {
      closeDaily(g)
      games.delete(g.code)
    } else send(g)
  }
  function bind(socket, g, p) {
    if (p.socket) {
      p.socket.data.seat = null
      p.socket.emit('removed', 'Your seat was opened in another tab.')
    }
    socket.data.seat = { g, p }
    p.online = true
    p.voice = p.mic = false
    p.socket = socket
    p.token ||= randomUUID()
    if (!g.find(g.host)?.online) g.host = p.id
    socket.emit('seat', { token: p.token, code: g.code })
    send(g)
  }
  io.on('connection', (socket) => {
    let start = Date.now(),
      count = 0
    socket.on('command', async (msg, reply) => {
      if (typeof reply !== 'function') return
      try {
        if (Date.now() - start > 2000) {
          start = Date.now()
          count = 0
        }
        check(++count <= 28, 'Slow down a moment.')
        const { type, value, round } = msg || {}
        if (!socket.data.seat) {
          if (type === 'resume') {
            const g = games.get(value?.code)
            const p = g?.players.find((p) => p.token && p.token === value?.token)
            check(p, 'This seat has expired.')
            bind(socket, g, p)
          } else {
            check(['create', 'solo', 'join'].includes(type), 'Return to the main menu.')
            const p = player(value?.name, value?.face)
            if (type === 'join') {
              const g = games.get(String(value?.code).trim().toUpperCase())
              check(g && !g.solo, 'Room not found. Check the code.')
              if (p.name === 'Guest') {
                let number = 2
                while (g.players.some((x) => x.name.toLowerCase() === p.name.toLowerCase()))
                  p.name = 'Guest ' + number++
              }
              g.add(p)
              bind(socket, g, p)
            } else {
              let id = code()
              while (games.has(id)) id = code()
              const g = new Game(id, p, type === 'solo')
              if (g.solo) {
                const n = Number(value.size)
                check(Number.isInteger(n) && n >= minPlayers && n <= maxPlayers)
                while (g.players.length < n) g.bot()
                g.start(value.role)
              }
              games.set(id, g)
              bind(socket, g, p)
            }
          }
          return reply({ ok: true })
        }
        const { g, p } = socket.data.seat
        if (type === 'leave') {
          unseat(g, p, true)
          return reply({ ok: true })
        }
        check(round === g.round, 'The phase has changed.')
        if (['start', 'add', 'remove', 'duration', 'replay'].includes(type)) {
          check(g.host === p.id, 'Only the host can do this.')
          if (type === 'replay') {
            check(g.phase === 'end')
            g.reset()
            if (g.solo) g.start(value)
          } else {
            check(g.phase === 'lobby')
            if (type === 'start') {
              check(
                g.players.every((x) => x.bot || x.online),
                'Remove disconnected players first.',
              )
              g.start()
            }
            if (type === 'add') g.bot()
            if (type === 'remove') {
              const target = g.find(value)
              check(target && target !== p)
              target.socket?.emit('removed', 'The host removed you from this room.')
              unseat(g, target, true)
            }
            if (type === 'duration') {
              check([45, 90, 150].includes(value))
              g.duration = value
            }
          }
        } else if (type === 'voice') {
          check(g.phase === 'day' && !g.solo && p.alive)
          // Ignore replies to cancelled join attempts, including late Daily token requests.
          const voiceRequest = (p.voiceRequest || 0) + 1
          p.voiceRequest = voiceRequest
          if (value === 'join') {
            check(!p.voice, 'Already in voice.')
            const access = useDaily ? await dailyAccess(g, p) : { iceServers }
            check(
              g.round === round && p.socket === socket && p.voiceRequest === voiceRequest,
              'Discussion ended.',
            )
            const peers = g.active.filter((x) => x !== p && x.voice).map((x) => x.id)
            p.voice = p.mic = true
            send(g)
            return reply({ ok: true, peers, ...access })
          }
          p.voice = value !== 'leave' && p.voice
          p.mic = p.voice && value === 'unmute'
        } else {
          if (type === 'chat') {
            check(!p.lastChat || Date.now() - p.lastChat > 450, 'Slow down a moment.')
            p.lastChat = Date.now()
          }
          g.action(p, type, value)
          g.tick()
        }
        send(g)
        reply({ ok: true })
      } catch (e) {
        reply({ error: e.message || 'Action failed.' })
      }
    })
    let signals = 0,
      windowStart = Date.now()
    socket.on('signal', (msg) => {
      if (useDaily || !socket.data.seat || !msg) return
      if (Date.now() - windowStart > 5000) {
        signals = 0
        windowStart = Date.now()
      }
      if (++signals > 240) return
      const { g, p } = socket.data.seat
      const to = g.find(msg.to)
      if (
        g.phase !== 'day' ||
        g.round !== msg.round ||
        !p.voice ||
        !to?.voice ||
        !p.alive ||
        !to.alive ||
        p === to
      )
        return
      to.socket?.emit('signal', { from: p.id, round: g.round, data: msg.data })
    })
    socket.on('disconnect', () => {
      const seat = socket.data.seat
      if (seat) unseat(seat.g, seat.p)
    })
  })
  const clock = setInterval(() => {
    const now = Date.now()
    for (const g of games.values()) {
      if (!g.humans.length) {
        if (g.players.every((p) => p.bot || now - p.gone > 300000)) {
          closeDaily(g)
          games.delete(g.code)
        }
        continue
      }
      if (!playing(g)) {
        for (const p of g.players)
          if (!p.online && !p.bot && now - p.gone > 30000) unseat(g, p, true)
      } else if (g.tick(now)) send(g)
    }
  }, 300)
  server.on('close', () => clearInterval(clock))
  return { server, io }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  createApp().server.listen(port, '0.0.0.0', () => console.log('Mafia listening on ' + port))
}
