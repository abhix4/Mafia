import { randomInt, randomUUID } from 'node:crypto'
import { roles, deck, botNames, minPlayers, maxPlayers, eligible } from './rules.js'

const pick = (items) => items[randomInt(items.length)]
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}
export function check(ok, message = 'That move is unavailable.') {
  if (!ok) throw new Error(message)
}
export function cleanName(value) {
  const name = String(value || '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  check(name && name.length <= 16, 'Enter a name up to 16 characters.')
  return name
}
export function player(name, face, bot = false) {
  return {
    id: randomUUID(),
    name: cleanName(name),
    face: Number.isInteger(face) && face >= 0 && face < 16 ? face : 0,
    bot,
    online: false,
    alive: true,
  }
}
export function tally(ids) {
  const counts = new Map()
  for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1)
  const high = Math.max(...counts.values())
  return [...counts.keys()].filter((k) => counts.get(k) === high)
}

export class Game {
  constructor(code, host, solo = false) {
    this.code = code
    this.solo = solo
    this.host = host.id
    this.players = [host]
    this.duration = 90
    this.phase = 'lobby'
    this.day = 0
    this.messages = []
    this.deadline = 0
  }
  get living() {
    return this.players.filter((p) => p.alive)
  }
  get humans() {
    return this.players.filter((p) => p.online)
  }
  get active() {
    return this.living.filter((p) => p.online)
  }
  find(id) {
    return this.players.find((p) => p.id === id)
  }
  add(p) {
    check(
      this.phase === 'lobby' && this.players.length < maxPlayers,
      'Room is full or the game has started.',
    )
    check(
      !this.players.some((x) => x.name.toLowerCase() === p.name.toLowerCase()),
      'Name taken. Pick another alias.',
    )
    if (this.players.some((x) => x.face === p.face)) p.face = this.freeFace()
    this.players.push(p)
  }
  freeFace() {
    return pick(botNames.map((_, i) => i).filter((i) => !this.players.some((x) => x.face === i)))
  }
  bot() {
    const face = this.freeFace()
    const name =
      botNames.find(
        (n, i) => i === face && !this.players.some((p) => p.name.toLowerCase() === n.toLowerCase()),
      ) || botNames.find((n) => !this.players.some((p) => p.name.toLowerCase() === n.toLowerCase()))
    this.add(player(name, face, true))
  }
  start(role) {
    check(
      this.phase === 'lobby' && this.players.length >= minPlayers,
      'You need at least 5 players. Add some bots!',
    )
    const cards = shuffle(deck(this.players.length))
    if (this.solo && Object.hasOwn(roles, role))
      cards.unshift(...cards.splice(cards.indexOf(role), 1))
    this.winner = null
    this.day = 1
    this.messages = []
    this.verdict = null
    this.report = null
    this.players.forEach((p, i) =>
      Object.assign(p, { role: cards[i], alive: true, notes: [], claim: null, previous: null }),
    )
    this.enter('reveal')
  }
  reset() {
    this.players = this.players.filter((x) => x.online || x.bot)
    for (const p of this.players) {
      Object.assign(p, { alive: true, role: null, notes: [], claim: null, previous: null })
    }
    this.winner = this.report = this.verdict = null
    this.messages = []
    this.day = 0
    this.enter('lobby')
  }
  enter(phase, now = Date.now()) {
    this.phase = phase
    this.round = randomUUID()
    this.started = now
    const time = { reveal: 18, night: 32, day: this.duration, vote: 30, verdict: 15 }[phase]
    this.deadline = this.solo || !time ? 0 : now + time * 1000
    for (const p of this.players) {
      p.choice = null
      p.ready = false
      p.voice = false
      p.mic = false
      p.claim = null
      p.answered = false
    }
    if (phase === 'day') {
      this.say('Day ' + this.day + ' · ' + this.report)
      this.speakers = shuffle(this.living.filter((p) => !p.online))
      this.nextTalk = now + 600
      if (this.speakers.length) this.talk(this.speakers.shift())
    }
  }
  say(text, p) {
    this.messages.push({ id: randomUUID(), from: p?.id, text, day: this.day })
    if (this.messages.length > 120) this.messages.shift()
  }
  talk(p) {
    if (p.online || !p.alive || p.claim) return
    const others = this.living.filter((x) => x !== p)
    const suspects = others.filter((x) => p.role !== 'Mafia' || x.role !== 'Mafia')
    const enemy = p.notes.find((n) => n.mafia && this.find(n.id).alive)
    if (enemy) {
      p.claim = enemy.id
      this.say('I’m the Detective. I checked ' + this.find(enemy.id).name + ' and found Mafia.', p)
      return
    }
    const accuser = suspects.find((x) => x.claim === p.id)
    const unknown = suspects.filter((x) => !p.notes.some((n) => n.id === x.id))
    const pool = unknown.length ? unknown : suspects
    const prior = pool.find((x) => x.previous === p.id)
    const suspect = (pool.includes(accuser) && accuser) || prior || pick(pool)
    p.claim = suspect.id
    const n = suspect.name
    const detectiveOut = this.players.some((x) => x.role === 'Detective' && !x.alive)
    if (p.role === 'Mafia' && !detectiveOut && Math.random() < 0.22) {
      this.say('I’m the Detective. I checked ' + n + ' and found Mafia.', p)
      return
    }
    const lines = [
      'I’ve got a bad feeling about ' + n + '.',
      'What’s your alibi, ' + n + '?',
      n + ', give us a reason to trust you.',
      'Anyone else suspicious of ' + n + '?',
      'My money’s on ' + n + '.',
      'Keep an eye on ' + n + ' today.',
      'I’d like to hear from ' + n + ' first.',
    ]
    this.say(
      suspect === accuser
        ? pick([
            n + ' is trying to frame me!',
            'Nice try, ' + n + '. I’m with the town.',
            'Why point at me, ' + n + '?',
          ])
        : prior
          ? n + ' voted against me last time. I won’t forget that.'
          : pick(lines),
      p,
    )
  }
  question(bot, asker) {
    if (!bot || bot.online || !bot.alive || bot.answered) return
    bot.answered = true
    if (!bot.claim) {
      this.talk(bot)
      return
    }
    const suspect = this.find(bot.claim)
    const prior = this.find(suspect.previous)
    const defense = this.living.find((x) => x !== asker && x.claim === bot.id)
    const support = this.living.find((x) => x !== bot && x.claim === suspect.id)
    const lines = [
      'If you vote me out, ' + suspect.name + ' gets away with it.',
      'I’m with the town, ' + asker.name + '. I’d put ' + suspect.name + ' on the stand.',
      'Ask ' + suspect.name + ' where they were when the lights went out.',
    ]
    if (prior) lines.push(suspect.name + ' voted for ' + prior.name + ' last round. Ask them why.')
    if (defense) lines.push(defense.name + ' is after me, too. Are you working together?')
    if (support) lines.push('Even ' + support.name + ' suspects ' + suspect.name + '.')
    this.say(pick(lines), bot)
  }
  action(p, type, value) {
    if (type === 'finish') {
      check(this.solo && !p.alive && !this.winner)
      // Bound the simulation even if a string of tied votes and saves occurs.
      for (let i = 0; i < 200 && !this.winner; i++) this.advance()
    } else if (type === 'chat') {
      check(this.phase === 'lobby' || (this.phase === 'day' && p.alive))
      check(
        typeof value === 'string' && value.trim() && value.length <= 240,
        'Messages must be 1–240 characters.',
      )
      this.say(value.trim(), p)
      if (this.phase === 'day') {
        const words = value.toLowerCase().split(/[^\p{L}\p{N}]+/u)
        this.question(
          this.living.find((x) => x.bot && words.includes(x.name.toLowerCase())),
          p,
        )
      }
    } else if (type === 'accuse') {
      const target = this.find(value)
      check(this.phase === 'day' && !p.claim && target && eligible(p, target, this.phase))
      p.claim = target.id
      this.say('I suspect ' + target.name + '.', p)
      if (target.bot) this.question(target, p)
    } else if (type === 'choose') {
      check(p.alive && !p.ready && ['vote', 'night'].includes(this.phase))
      const target = this.find(value)
      check(
        (value === 'skip' && this.phase === 'vote') || (target && eligible(p, target, this.phase)),
      )
      p.choice = value
      p.ready = true
    } else if (type === 'ready') {
      check(
        ['verdict', 'reveal', 'day'].includes(this.phase) ||
          (this.phase === 'night' && p.role === 'Civilian'),
      )
      check(p.alive || this.phase === 'verdict')
      p.ready = true
    } else throw new Error('Unknown action.')
  }
  // Bots use only their own investigations, shared Mafia choices and public statements.
  botTarget(p) {
    const possible = this.living.filter((x) => eligible(p, x, this.phase))
    if (!possible.length) return null
    if (this.phase === 'night') {
      if (p.role === 'Detective') {
        const fresh = possible.filter((x) => !p.notes.some((n) => n.id === x.id))
        return pick(fresh.length ? fresh : possible)
      }
      if (p.role === 'Mafia') {
        const teammate = this.living.find((x) => x.role === 'Mafia' && x.choice)
        if (teammate) return this.find(teammate.choice)
        const bots = possible.filter((x) => x.bot)
        if (this.day === 1 && bots.length) return pick(bots)
      }
      return pick(possible)
    }
    const enemy = possible.find((x) => p.notes.some((n) => n.id === x.id && n.mafia))
    if (enemy) return enemy
    const score = (x) => {
      if (p.role === 'Mafia' && x.role === 'Mafia') return -100
      if (p.notes.some((n) => n.id === x.id && !n.mafia)) return -50
      let weight = Math.random() * 3
      if (p.claim === x.id) weight += 1.4
      if (x.claim === p.id) weight += 0.7
      for (const voter of this.living) {
        if (voter !== p && voter.claim === x.id) weight += voter.online ? 1.7 : 0.65
      }
      return weight
    }
    return possible
      .map((target) => ({ target, weight: score(target) }))
      .sort((a, b) => b.weight - a.weight)[0].target
  }
  finishIfWon() {
    const mafia = this.living.filter((p) => p.role === 'Mafia').length
    if (mafia && mafia * 2 < this.living.length) return false
    this.winner = mafia ? 'Mafia' : 'Town'
    this.enter('end')
    return true
  }
  advance() {
    if (this.phase === 'reveal') return this.enter('night')
    if (this.phase === 'day') {
      while (this.speakers.length) this.talk(this.speakers.shift())
      return this.enterVote()
    }
    if (this.phase === 'verdict') {
      this.day++
      return this.enter('night')
    }
    if (!['night', 'vote'].includes(this.phase)) return
    for (const p of this.living) {
      if (!p.online && !p.choice) p.choice = this.botTarget(p)?.id || null
    }
    if (this.phase === 'night') {
      const picks = this.living.filter((p) => p.role === 'Mafia' && p.choice).map((p) => p.choice)
      const victim = picks.length ? this.find(pick(tally(picks))) : null
      const saved = this.living.find((p) => p.role === 'Doctor')?.choice
      const det = this.living.find((p) => p.role === 'Detective')
      if (det?.choice) {
        const target = this.find(det.choice)
        det.notes.push({
          day: this.day,
          id: target.id,
          name: target.name,
          mafia: target.role === 'Mafia',
        })
      }
      if (victim && victim.id !== saved) {
        victim.alive = false
        this.report = victim.name + ' was killed last night. Role revealed · ' + victim.role + '.'
      } else
        this.report = victim
          ? 'The Doctor stopped an attack. Everyone survived.'
          : 'A quiet night. Nobody was killed.'
      this.verdict = null
      if (!this.finishIfWon()) this.enter('day')
    } else {
      const ballots = this.living.map((p) => ({ from: p.id, to: p.choice || 'skip' }))
      const winners = tally(ballots.map((b) => b.to))
      const out = winners.length === 1 && this.find(winners[0])
      this.living.forEach((p) => {
        p.previous = p.choice
      })
      if (out) out.alive = false
      const result = out
        ? out.name + ' was voted out. Role revealed · ' + out.role + '.'
        : winners.length > 1
          ? 'Tied vote. Nobody was eliminated.'
          : 'The town skipped the vote.'
      this.verdict = { result, ballots }
      this.say(result)
      if (!this.finishIfWon()) this.enter('verdict')
    }
  }
  enterVote() {
    const claims = this.players.map((p) => p.claim)
    this.enter('vote')
    this.players.forEach((p, i) => {
      p.claim = claims[i]
    })
  }
  tick(now = Date.now()) {
    if (['end', 'lobby'].includes(this.phase)) return false
    if (this.phase === 'day' && this.speakers.length && now >= this.nextTalk) {
      this.talk(this.speakers.shift())
      this.nextTalk = now + 2300
      return true
    }
    const voters = this.phase === 'verdict' ? this.humans : this.active
    const auto = !this.active.length && now - this.started > 2500
    if (
      (this.deadline && now >= this.deadline) ||
      auto ||
      (voters.length && voters.every((p) => p.ready))
    ) {
      this.advance()
      return true
    }
    return false
  }
  view(me) {
    const {
      code,
      solo,
      host,
      phase,
      day,
      round,
      deadline,
      duration,
      messages,
      verdict,
      report,
      winner,
    } = this
    const show = (p) =>
      p === me || !p.alive || phase === 'end' || (me.role === 'Mafia' && p.role === 'Mafia')
    return {
      code,
      solo,
      host,
      phase,
      day,
      round,
      deadline,
      duration,
      messages,
      verdict,
      report,
      winner,
      me: me.id,
      notes: me.notes,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        face: p.face,
        bot: p.bot,
        alive: p.alive,
        online: p.online,
        role: show(p) ? p.role : undefined,
        choice:
          p === me || (phase === 'night' && me.role === 'Mafia' && p.role === 'Mafia')
            ? p.choice
            : undefined,
        ready: phase !== 'night' || p === me ? p.ready : undefined,
        claim: p.claim,
        voice: p.voice,
        mic: p.mic,
      })),
    }
  }
}
