import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Crown,
  Eye,
  HeartPulse,
  Link2,
  Mic,
  MicOff,
  Moon,
  Plus,
  Search,
  Send,
  Skull,
  Spade,
  Sun,
  Timer,
  UserRound,
  Vote,
  X,
} from 'lucide-react'
import { roles, mafiaCount, eligible, minPlayers, maxPlayers } from '../rules'
import { Face } from './art'
import { Voice } from './voice'

const icons = { Mafia: Spade, Doctor: HeartPulse, Detective: Search, Civilian: UserRound }
const jobs = {
  Mafia: 'Choose a town member to eliminate.',
  Doctor: 'Choose who to protect, including yourself.',
  Detective: 'Choose a player to investigate.',
  Civilian: 'Close your eyes. You have no night action.',
}
const colors = { Mafia: '#ff554d', Doctor: '#8dd5bd', Detective: '#9ec3e8', Civilian: '#e7bd77' }
const phases = {
  lobby: 'Waiting room',
  night: 'Night',
  day: 'Day',
  vote: 'Vote',
  verdict: 'Verdict',
  end: 'Game over',
}

export function Deal({ count }) {
  const m = mafiaCount(count)
  return (
    <div className="deal">
      {Object.entries({ Mafia: m, Detective: 1, Doctor: 1, Civilian: count - m - 2 }).map(
        ([r, n]) => {
          const Icon = icons[r]
          return (
            <span key={r}>
              <Icon color={colors[r]} />
              {n} {r}
              {r === 'Civilian' ? 's' : ''}
            </span>
          )
        },
      )}
    </div>
  )
}
export function RoleText({ me, game }) {
  const Icon = icons[me.role]
  const mates = game.players.filter((p) => p !== me && p.role === 'Mafia')
  return (
    <div className="role-card" style={{ '--accent': colors[me.role] }}>
      <span className="label">Your secret role</span>
      <Icon size={56} strokeWidth={1.45} />
      <h2>{me.role}</h2>
      <p>{roles[me.role]}</p>
      {me.role === 'Mafia' && mates.length > 0 && <b>Partner · {mates[0].name}</b>}
    </div>
  )
}
export function Notes({ notes }) {
  return (
    <div className="notes">
      {notes.map((n) => (
        <div key={n.day}>
          Night {n.day} · {n.name} is {n.mafia ? 'Mafia' : 'with the town'}
        </div>
      ))}
    </div>
  )
}
function Clock({ game }) {
  const [time, setTime] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setTime(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  const s = Math.max(0, Math.ceil((game.deadline - time - game.offset) / 1000))
  return (
    <span className={'clock ' + (s < 10 ? 'error' : '')}>
      <Timer />
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  )
}

function Chat({ game, me, act, online, notify }) {
  const [text, setText] = useState('')
  const ref = useRef()
  const lobby = game.phase === 'lobby'
  useEffect(() => {
    ref.current.scrollTop = ref.current.scrollHeight
  }, [game.messages.at(-1)?.id])
  async function submit(e) {
    e.preventDefault()
    if (text.trim() && (await act('chat', text))) setText('')
  }
  return (
    <aside className="panel chat" id="chat">
      <h3>{lobby ? 'Room chat' : 'Town discussion'}</h3>
      {!lobby && !game.solo && me.alive && online && (
        <Voice key={game.round} {...{ game, me, notify }} />
      )}
      <div ref={ref} className="messages" aria-live="polite">
        {!game.messages.length && <p>Say hello while you wait for the others.</p>}
        {game.messages.map((m) => {
          const from = game.players.find((x) => x.id === m.from)
          return m.from ? (
            <div className="line" key={m.id}>
              <Face n={from?.face} />
              <div>
                <b>
                  {from?.name || 'Former player'}
                  {m.from === me.id ? ' · You' : from?.bot ? ' · Bot' : ''}
                </b>
                {m.text}
              </div>
            </div>
          ) : (
            <div className="event" key={m.id}>
              {m.text}
            </div>
          )
        })}
      </div>
      {me.alive && (
        <form onSubmit={submit} className="chatbox">
          <input
            maxLength={240}
            aria-label="Message"
            placeholder={lobby ? 'Say hello…' : 'Make your case…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="round" disabled={!text.trim()} aria-label="Send">
            <Send />
          </button>
        </form>
      )}
    </aside>
  )
}
function Invite({ game, notify }) {
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      notify('Copied to clipboard')
    } catch {
      window.prompt('Copy invitation', value)
    }
  }
  return (
    <div className="invite">
      <button title="Copy room code" onClick={() => copy(game.code)}>
        <span className="label">Room code</span>
        <strong>{game.code}</strong>
        <Copy />
      </button>
      <button
        className="text-btn"
        onClick={() => copy(location.origin + location.pathname + '?room=' + game.code)}
      >
        <Link2 />
        Copy invite link
      </button>
    </div>
  )
}

function Roster({ game, me, act, host, choice, select }) {
  const { phase, players } = game
  const lobby = phase === 'lobby'
  return (
    <div className="roster">
      {players.map((p) => {
        const canPick = eligible(me, p, phase) && !me.ready && !(phase === 'day' && me.claim)
        const selected =
          (me.choice || (phase === 'day' && me.claim) || choice) === p.id &&
          ['day', 'vote', 'night'].includes(phase)
        const status = !p.alive
          ? 'Out'
          : !p.online && !p.bot
            ? 'Away'
            : p.bot
              ? 'Bot'
              : p === me
                ? 'You'
                : lobby
                  ? 'Joined'
                  : 'Alive'
        const pickedByPartner =
          phase === 'night' &&
          me.role === 'Mafia' &&
          players.some((x) => x !== me && x.choice === p.id)
        return (
          <div
            className={
              'seat ' +
              (!p.alive ? 'dead ' : '') +
              (selected ? 'chosen ' : '') +
              (canPick ? 'pickable' : '')
            }
            key={p.id}
          >
            <button
              title={p.name}
              className="identity"
              disabled={!canPick}
              onClick={() => select(p.id)}
              aria-pressed={selected}
            >
              <Face n={p.face} />
              <span>
                <b title={p.name}>{p.name}</b>
                <small>
                  {status}
                  {p === me && !me.alive ? ' · You' : ''}
                  {p.role && (p !== me || phase === 'end') && (
                    <em style={{ color: colors[p.role] }}> · {p.role}</em>
                  )}
                  {pickedByPartner ? ' · Marked' : ''}
                </small>
              </span>
              {!p.alive ? (
                <Skull />
              ) : selected ? (
                <Check />
              ) : lobby && game.host === p.id ? (
                <Crown color="#e7bd77" />
              ) : p.voice ? (
                p.mic ? (
                  <Mic color="#8dd5bd" />
                ) : (
                  <MicOff />
                )
              ) : p.ready && ['day', 'vote', 'verdict'].includes(phase) ? (
                <Check />
              ) : null}
            </button>
            {lobby && host && p !== me && (
              <button
                className="remove"
                title={'Remove ' + p.name}
                onClick={() => act('remove', p.id)}
              >
                <X />
              </button>
            )}
          </div>
        )
      })}
      {lobby && host && players.length < maxPlayers && (
        <button className="addbot" onClick={() => act('add')}>
          <Bot />
          Add bot
          <Plus />
        </button>
      )}
    </div>
  )
}
function Ballots({ game }) {
  const name = (id) => game.players.find((p) => p.id === id)?.name || 'Skip'
  return (
    <div className="ballots">
      {game.verdict.ballots.map((b) => (
        <span key={b.from}>
          {name(b.from)} <ArrowRight />
          {name(b.to)}
        </span>
      ))}
    </div>
  )
}
function Round({ game, me, act, notify, online, open }) {
  const [choice, select] = useState(null)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  const { phase, players, day, solo, deadline, report, verdict } = game
  const lobby = phase === 'lobby',
    end = phase === 'end',
    host = me.id === game.host,
    count = players.length
  const chat = lobby || phase === 'day'
  const Icon = phase === 'day' ? Sun : phase === 'night' ? Moon : phase === 'vote' ? Vote : Spade
  const name = players.find((p) => p.id === choice)?.name
  const win = (me.role === 'Mafia') === (game.winner === 'Mafia')
  if (phase === 'reveal')
    return (
      <main className="reveal panel">
        <RoleText me={me} game={game} />
        <Deal count={count} />
        <button className="primary action" disabled={me.ready} onClick={() => act('ready')}>
          {me.ready ? 'Waiting for others' : 'Begin night'}
          <ArrowRight />
        </button>
        {deadline > 0 && <Clock game={game} />}
      </main>
    )
  const title = end ? game.winner + ' wins' : phases[phase] + (lobby ? '' : ' ' + day)
  return (
    <main className={'board ' + (chat ? '' : 'compact')}>
      <div className="panel main-panel">
        <div className="heading">
          <h2>
            <Icon />
            {title}
          </h2>
          {deadline > 0 && <Clock game={game} />}
          {lobby && (
            <span>
              {count} / {maxPlayers}
            </span>
          )}
          {end && <span className="label">{win ? 'Victory' : 'Defeat'}</span>}
        </div>
        {lobby ? (
          <Invite game={game} notify={notify} />
        ) : (
          !end && (
            <div className="subbar">
              <button className="text-btn" onClick={() => open('role')}>
                <Eye />
                My role
              </button>
              {phase === 'day' && (
                <a className="jump" href="#chat">
                  {solo ? 'Chat' : 'Voice & chat'}
                </a>
              )}
              <span>
                {players.filter((p) => p.alive).length} / {count} alive
              </span>
            </div>
          )
        )}
        {!me.alive && !end && (
          <>
            <p className="event">You’re out. Watch the remaining players.</p>
            {solo && (
              <button className="secondary action" onClick={() => act('finish')}>
                Skip to results
                <ArrowRight />
              </button>
            )}
          </>
        )}
        {phase === 'night' && me.alive && (
          <>
            <p>{jobs[me.role]}</p>
            {game.notes?.length > 0 && <Notes notes={game.notes} />}
          </>
        )}
        {phase === 'day' && (
          <>
            <p>{report}</p>
            {game.notes?.length > 0 && me.alive && <Notes notes={game.notes} />}
            {me.alive && !me.ready && (
              <p className="hint">
                {me.claim
                  ? 'Accusation sent.'
                  : solo
                    ? 'Mention a bot by name to question them. Select a suspect to make an accusation.'
                    : 'Discuss in chat or accuse someone by selecting their portrait.'}
              </p>
            )}
          </>
        )}
        {phase === 'vote' && me.alive && (
          <>
            <p>Who should leave town? A tie or a winning skip spares everyone.</p>
            {game.notes?.length > 0 && <Notes notes={game.notes} />}
          </>
        )}
        {(phase === 'verdict' || end) && (
          <>
            <p>{verdict?.result || report}</p>
            {verdict && <Ballots game={game} />}
          </>
        )}
        <Roster {...{ game, me, act, choice, select, host }} />
        {lobby && (
          <>
            {count >= minPlayers && <Deal count={count} />}
            <div className="subbar">
              Discussion time
              {host ? (
                <select
                  aria-label="Discussion time"
                  value={game.duration}
                  onChange={(e) => act('duration', +e.target.value)}
                >
                  {[45, 90, 150].map((t) => (
                    <option key={t} value={t}>
                      {t} seconds
                    </option>
                  ))}
                </select>
              ) : (
                <b>{game.duration} seconds</b>
              )}
            </div>
            {host ? (
              <button
                className="primary action"
                disabled={count < minPlayers}
                onClick={() => act('start')}
              >
                {count < minPlayers ? 'Need ' + (minPlayers - count) + ' more' : 'Start game'}
                <ArrowRight />
              </button>
            ) : (
              <p>Waiting for the host to start…</p>
            )}
          </>
        )}
        {end &&
          (host ? (
            <button className="primary action" onClick={() => act('replay')}>
              {solo ? 'Play again' : 'Back to lobby'}
              <ArrowRight />
            </button>
          ) : (
            <p>Waiting for the host to return to the lobby…</p>
          ))}
        {!lobby && !end && (me.alive || phase === 'verdict') && (
          <div className="actions">
            {me.ready ? (
              <span className="waiting">
                <Check />
                Waiting for others…
              </span>
            ) : (phase === 'night' && me.role !== 'Civilian') || phase === 'vote' ? (
              <>
                {phase === 'vote' && (
                  <button className="secondary action" onClick={() => act('choose', 'skip')}>
                    Skip
                  </button>
                )}
                <button
                  className="primary action"
                  disabled={!choice}
                  onClick={() => act('choose', choice)}
                >
                  {phase === 'vote' ? 'Vote' : 'Confirm'}
                  {name ? ' · ' + name : ''}
                  <Check />
                </button>
              </>
            ) : (
              <>
                {phase === 'day' && !me.claim && choice && (
                  <button className="secondary action" onClick={() => act('accuse', choice)}>
                    Accuse {name}
                  </button>
                )}
                <button className="primary action" onClick={() => act('ready')}>
                  {phase === 'day' ? 'Ready to vote' : phase === 'night' ? 'Sleep' : 'Next night'}
                  <ArrowRight />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {chat && <Chat {...{ game, me, act, notify, online }} />}
    </main>
  )
}
export function Table(props) {
  return <Round key={props.game.round || 'lobby'} {...props} />
}
