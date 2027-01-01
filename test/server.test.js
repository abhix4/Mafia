import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { io as client } from 'socket.io-client'
import { createApp } from '../server.js'
import { dailyAccess, closeDaily } from '../daily.js'

test(
  'private lobby, reconnect, host transfer, phase controls and voice permissions',
  { timeout: 10000 },
  async (t) => {
    const { io, server } = createApp()
    const sockets = []
    t.after(async () => {
      sockets.forEach((s) => s.disconnect())
      await io.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    async function connect() {
      const s = client('http://127.0.0.1:' + server.address().port, { transports: ['websocket'] })
      sockets.push(s)
      s.on('state', (x) => {
        s.state = x
      })
      s.on('seat', (x) => {
        s.seat = x
      })
      s.cmd = (type, value, round = s.state?.round) =>
        s.timeout(2000).emitWithAck('command', { type, value, round })
      await once(s, 'connect')
      return s
    }
    const [a, b, c, d] = await Promise.all(Array.from({ length: 4 }, connect))
    assert.ok((await a.cmd('create', { name: 'Amal' })).ok)
    const code = a.state.code
    assert.equal(code.length, 6)
    assert.ok((await b.cmd('join', { name: 'Amal', code })).error)
    assert.ok((await b.cmd('join', { name: 'Bao', code })).ok)
    assert.ok((await b.cmd('start')).error)
    assert.ok((await b.cmd('add')).error)
    assert.ok((await b.cmd('voice', 'join')).error)
    assert.ok((await c.cmd('resume', { code, token: b.state.me })).error)
    assert.ok(!JSON.stringify(b.state).includes(a.seat.token))
    const transferred = once(b, 'state')
    a.disconnect()
    await transferred
    assert.equal(b.state.host, b.state.me)
    assert.ok((await c.cmd('resume', a.seat)).ok)
    assert.equal(c.state.me, a.state.me)
    assert.equal(c.state.host, b.state.me)
    assert.ok((await b.cmd('start')).error)
    for (let i = 0; i < 3; i++) await b.cmd('add')
    const started = once(c, 'state')
    await b.cmd('start')
    await started
    assert.equal(b.state.phase, 'reveal')
    assert.ok((await d.cmd('join', { name: 'Dan', code })).error)
    const reveal = b.state.round
    await b.cmd('ready')
    const night = once(b, 'state')
    await c.cmd('ready')
    await night
    assert.equal(b.state.phase, 'night')
    assert.ok((await b.cmd('ready', null, reveal)).error)
    assert.ok((await c.cmd('voice', 'join')).error)
    for (const s of [b, c]) {
      const me = s.state.players.find((p) => p.id === s.state.me)
      const target = s.state.players.find((p) => p.bot && !p.role)
      const res = await (me.role === 'Civilian' ? s.cmd('ready') : s.cmd('choose', target.id))
      assert.ok(res.ok)
    }
    if (b.state.phase === 'night') await once(b, 'state')
    assert.equal(b.state.phase, 'day')
    if (b.state.provider === 'WebRTC') {
      const first = await b.cmd('voice', 'join')
      assert.deepEqual(first.peers, [])
      const second = await c.cmd('voice', 'join')
      assert.deepEqual(second.peers, [b.state.me])
      const signal = once(c, 'signal')
      b.emit('signal', { to: c.state.me, data: 'offer', round: b.state.round })
      assert.equal((await signal)[0].from, b.state.me)
      await b.cmd('voice', 'mute')
      assert.equal(b.state.players.find((p) => p.id === b.state.me).mic, false)
    }
    await b.cmd('ready')
    await c.cmd('ready')
    assert.equal(c.state.phase, 'vote')
    assert.ok(c.state.players.every((p) => !p.voice && !p.mic))
    assert.ok((await c.cmd('voice', 'join')).error)
  },
)

test('Daily creates one private room per discussion and scoped audio tokens', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, opts, body: opts.body && JSON.parse(opts.body) })
    return Response.json(
      url.endsWith('/rooms')
        ? { name: 'test', url: 'https://example.invalid/test' }
        : { token: 'mock' },
    )
  })
  const g = { deadline: Date.now() + 30000 }
  const user = { name: 'Player', id: '123' }
  const pair = await Promise.all([dailyAccess(g, user), dailyAccess(g, user)])
  assert.equal(pair[0].token, 'mock')
  assert.equal(calls.length, 3)
  assert.equal(calls[0].body.privacy, 'private')
  const p = calls[1].body.properties
  assert.deepEqual(p.permissions.canSend, ['audio'])
  assert.equal(p.room_name, 'test')
  assert.equal(p.eject_at_token_exp, true)
  assert.equal(p.exp, Math.ceil(g.deadline / 1000))
  closeDaily(g)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls.at(-1).opts.method, 'DELETE')
})
