import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, player, tally } from '../game.js'
import { deck, roles, eligible } from '../rules.js'

function game(n = 5) {
  const g = new Game('TEST', player('host', 0))
  for (let i = 1; i < n; i++) g.add(player('player ' + i, i))
  g.start()
  g.players.forEach((p, i) => {
    p.role = deck(n)[i]
    p.online = true
  })
  g.advance()
  return g
}

test('private roles, votes and night actions are filtered per player', () => {
  const g = game(8)
  const [doc, det, mob, partner, town] = g.players
  g.action(mob, 'choose', town.id)
  const visible = (p) =>
    g
      .view(p)
      .players.filter((x) => x.role)
      .map((x) => x.id)
  assert.deepEqual(visible(doc), [doc.id])
  assert.deepEqual(visible(partner), [mob.id, partner.id])
  assert.equal(g.view(partner).players[2].choice, town.id)
  assert.equal(g.view(det).players[2].choice, undefined)
  assert.equal(g.view(det).players[2].ready, undefined)
  assert.throws(() => g.action(partner, 'choose', mob.id))
  assert.throws(() => g.action(mob, 'choose', doc.id))
  assert.throws(() => g.action(det, 'choose', det.id))
  assert.throws(() => g.action(town, 'choose', det.id))
  assert.throws(() => g.action(doc, 'chat', 'listen'))
  g.action(doc, 'choose', town.id)
  g.action(det, 'choose', mob.id)
  g.advance()
  assert.equal(g.phase, 'day')
  assert.equal(g.living.length, 8)
  assert.equal(g.view(det).notes[0].mafia, true)
  assert.deepEqual(g.view(doc).notes, [])
  assert.throws(() => g.action(town, 'accuse', town.id))
  g.action(town, 'accuse', mob.id)
  g.advance()
  g.action(doc, 'choose', mob.id)
  assert.equal(g.view(town).players[0].choice, undefined)
  assert.throws(() => g.action(det, 'choose', det.id))
  assert.throws(() => g.action(doc, 'choose', det.id))
})

test('dead cannot act, plurality eliminates, parity gives Mafia the game', () => {
  const g = game()
  const [doc, det, mob, town] = g.players
  g.action(mob, 'choose', doc.id)
  g.advance()
  assert.equal(doc.alive, false)
  assert.throws(() => g.action(doc, 'chat', 'test'))
  assert.equal(g.view(det).players[0].role, 'Doctor')
  g.advance()
  assert.throws(() => g.action(doc, 'choose', mob.id))
  for (const p of g.living) g.action(p, 'choose', p === town ? 'skip' : town.id)
  g.advance()
  assert.equal(g.phase, 'verdict')
  assert.equal(g.verdict.ballots.length, 4)
  assert.equal(town.alive, false)
  g.advance()
  assert.equal(g.day, 2)
  g.action(mob, 'choose', det.id)
  g.advance()
  assert.equal(g.winner, 'Mafia')
  assert.equal(g.phase, 'end')
  assert.ok(g.view(doc).players.every((p) => p.role))
  g.reset()
  assert.equal(g.phase, 'lobby')
  assert.ok(g.players.every((p) => p.alive && !p.role))
})

test('ties and skips spare everyone, eliminating last Mafia wins for town', () => {
  const g = game()
  const [doc, det, mob] = g.players
  assert.deepEqual(tally([1, 1, 2, 2, 3]), [1, 2])
  for (const vote of ['tie', 'skip', 'town']) {
    g.advance()
    g.advance()
    if (vote === 'tie')
      g.players.forEach((p, i) => g.action(p, 'choose', i < 2 ? mob.id : i < 4 ? doc.id : 'skip'))
    if (vote === 'town')
      g.players.forEach((p) => g.action(p, 'choose', p === mob ? det.id : mob.id))
    g.advance()
    if (vote !== 'town') {
      assert.equal(g.living.length, 5)
      g.advance()
    }
  }
  assert.equal(g.winner, 'Town')
})

test('timers advance inactive rooms, joining an ongoing game fails', () => {
  const g = game()
  assert.throws(() => g.add(player('extra', 6)))
  assert.equal(g.tick(g.deadline - 50), false)
  assert.equal(g.tick(g.deadline), true)
  assert.equal(g.phase, 'day')
  g.tick(g.deadline)
  assert.equal(g.phase, 'vote')
})

test('bots respond to questions once per day', () => {
  const host = player('host', 0)
  host.online = true
  const g = new Game('ABC', host, true)
  while (g.players.length < 8) g.bot()
  g.start('Mafia')
  g.advance()
  g.advance()
  const bot = g.living.find((p) => p.bot)
  const m = g.messages.length
  g.action(host, 'chat', bot.name + ', explain!')
  assert.equal(g.messages.length, m + 2)
  assert.equal(g.messages.at(-1).from, bot.id)
  g.action(host, 'chat', bot.name)
  assert.equal(g.messages.length, m + 3)
})

test('solo play completes across all roles and sizes, including spectator transitions', () => {
  for (const role of Object.keys(roles)) {
    for (let n = 5; n <= 10; n++) {
      for (let trial = 0; trial < 10; trial++) {
        const me = player('host', 0)
        me.online = true
        const g = new Game('SOLO', me, true)
        while (g.players.length < n) g.bot()
        g.start(role)
        assert.equal(me.role, role)
        for (let i = 0; i < 300 && !g.winner; i++) {
          assert.equal(g.deadline, 0)
          if (me.alive) {
            if (g.phase === 'vote' || (g.phase === 'night' && role !== 'Civilian')) {
              g.action(me, 'choose', g.living.find((x) => eligible(me, x, g.phase)).id)
            } else g.action(me, 'ready')
          }
          g.tick(g.started + 3000)
        }
        assert.ok(g.winner)
      }
    }
  }
})

test('only an eliminated solo player can fast-forward', () => {
  const g = game()
  const [doc] = g.players
  assert.throws(() => g.action(doc, 'finish'))
  g.solo = true
  assert.throws(() => g.action(doc, 'finish'))
  doc.alive = false
  for (const p of g.living) {
    p.online = false
    p.bot = true
  }
  g.action(doc, 'finish')
  assert.ok(g.winner)
})
