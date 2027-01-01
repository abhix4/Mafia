import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  LogIn,
  Bot,
  ChevronRight,
  BookOpen,
  Settings,
  Volume2,
  VolumeX,
  Pencil,
  Users,
  Mic,
  X,
  Check,
  LogOut,
  ArrowRight,
  Sun,
  Moon,
  Vote,
  Spade,
} from 'lucide-react'
import '@fontsource/anton/latin.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource-variable/dm-sans'
import './style.css'
import { cmd, socket } from './connection'
import { Face, Backdrop, Title, foley } from './art'
import { roles } from '../rules'
import { Table, RoleText, Deal, Notes } from './table'

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
function usePref(key, fallback) {
  const [value, set] = useState(() => read(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }, [value, key])
  return [value, set]
}
const invite = new URLSearchParams(location.search).get('room')?.slice(0, 6).toUpperCase()
function homePath() {
  history.replaceState(null, '', location.pathname)
}

function Home({ open }) {
  return (
    <main className="home">
      <div className="menu">
        <Title />
        <div className="tag">
          <i />
          Trust No One
          <i />
        </div>
        <div className="choices">
          <button className="menu-btn primary" onClick={() => open('create')}>
            <Plus />
            Create Room
            <ChevronRight />
          </button>
          <button className="menu-btn secondary" onClick={() => open('join')}>
            <LogIn />
            Join Room
            <ChevronRight />
          </button>
          <button className="bots" onClick={() => open('solo')}>
            <Bot />
            Play with Bots
          </button>
        </div>
      </div>
    </main>
  )
}
function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="heading">
          <h2>{title}</h2>
          <button className="round" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Setup({ mode, profile, save, close, notify }) {
  const [name, setName] = useState(profile.name),
    [face, setFace] = useState(profile.face)
  const [code, setCode] = useState(invite || ''),
    [role, setRole] = useState('Random'),
    [size, setSize] = useState(8)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const editing = mode === 'profile',
    solo = mode === 'solo'
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) return setError('Choose a name first.')
    setBusy(true)
    const user = { name: name.trim(), face }
    try {
      if (!editing) await cmd(mode, { ...user, code: code.trim(), role, size })
      save(user)
      if (editing) notify('Profile updated')
      close()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Your name
        <input
          required
          autoComplete="nickname"
          maxLength="16"
          value={name}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          placeholder="Choose an alias"
        />
      </label>
      {editing && (
        <div>
          <span className="label">Portrait</span>
          <div className="portraits">
            {Array.from({ length: 16 }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={'Portrait ' + (i + 1)}
                aria-pressed={face === i}
                onClick={() => setFace(i)}
              >
                <Face n={i} />
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === 'join' && (
        <label>
          Room code
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="code-field"
            value={code}
            placeholder="ABC123"
            minLength={6}
            maxLength={6}
            required
            onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
          />
        </label>
      )}
      {mode === 'create' && (
        <p>
          Invite friends with a private room code. You need 5–10 players and can fill empty seats
          with bots.
        </p>
      )}
      {solo && (
        <>
          <label>
            Players including you
            <select value={size} onChange={(e) => setSize(+e.target.value)}>
              {[5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Your role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {['Random', ...Object.keys(roles)].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <p>{roles[role] || 'Get a secret role and play at your own pace. Bots use text chat.'}</p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary action" disabled={busy}>
        {editing
          ? 'Save profile'
          : solo
            ? 'Start game'
            : mode === 'create'
              ? 'Create room'
              : 'Join room'}
        {editing ? <Check /> : <ArrowRight />}
      </button>
    </form>
  )
}
function Help() {
  return (
    <div className="guide stack">
      <p>
        5–10 players. The town wins by eliminating all Mafia. The Mafia wins when they equal or
        outnumber the town.
      </p>
      <h3>
        <Spade />
        Secret roles
      </h3>
      <div>
        {Object.entries(roles).map(([r, tip]) => (
          <p key={r}>
            <b>{r}</b> · {tip}
          </p>
        ))}
      </div>
      <h3>
        <Moon />
        Night
      </h3>
      <p>
        Make your move in secret. Civilians sleep. At 7+ players there are two Mafia. If they
        disagree, a random pick between their targets decides.
      </p>
      <h3>
        <Sun />
        Day
      </h3>
      <p>
        Read the morning report. Talk in text or join voice with your mic on. Mention a bot by name
        to question them once per day. Accuse a suspect to sway the vote. Even a Detective claim can
        be a bluff. Voice closes when voting starts. Eliminated players can watch in silence.
      </p>
      <h3>
        <Vote />
        Vote
      </h3>
      <p>
        The most votes eliminate a player and reveal their role. A tie or a winning skip vote spares
        everyone. Repeat until one side wins.
      </p>
    </div>
  )
}
const titles = {
  profile: 'Your profile',
  create: 'Create room',
  join: 'Join room',
  solo: 'Play with bots',
  help: 'How to play',
  settings: 'Settings',
  leave: 'Leave room?',
  role: 'Your role',
}
function App() {
  const [profile, save] = usePref('mafia.profile', { name: 'Guest', face: 0 })
  const [sound, setSound] = usePref('mafia.sound', true)
  const [motion, setMotion] = usePref(
    'mafia.motion',
    !matchMedia('(prefers-reduced-motion:reduce)').matches,
  )
  const [game, setGame] = useState(null)
  const [modal, open] = useState(invite ? 'join' : null)
  const [online, setOnline] = useState(false),
    [toast, setToast] = useState('')
  const toastClock = useRef()
  function notify(message) {
    clearTimeout(toastClock.current)
    setToast(message)
    toastClock.current = setTimeout(() => setToast(''), 4000)
  }
  function close() {
    open(null)
  }
  function clear() {
    sessionStorage.removeItem('mafia.seat')
    setGame(null)
    close()
    homePath()
  }
  useEffect(() => {
    socket.on('connect', async () => {
      setOnline(true)
      const seat = JSON.parse(sessionStorage.getItem('mafia.seat') || 'null')
      if (seat && (!new URLSearchParams(location.search).has('room') || seat.code === invite)) {
        try {
          await cmd('resume', seat)
        } catch (e) {
          clear()
          notify(e.message)
        }
      }
    })
    socket.on('seat', (seat) => {
      sessionStorage.setItem('mafia.seat', JSON.stringify(seat))
      close()
      homePath()
    })
    socket.on('state', (state) => setGame({ ...state, offset: state.serverTime - Date.now() }))
    socket.on('disconnect', () => setOnline(false))
    socket.on('removed', (message) => {
      clear()
      notify(message)
    })
    socket.connect()
    return () => {
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [])
  useEffect(() => {
    if (game && sound) foley(true)
    if (game) close()
  }, [game?.round])
  async function act(type, value) {
    try {
      await cmd(type, value, game?.round)
      if (type === 'leave') clear()
      return true
    } catch (e) {
      notify(e.message)
      return false
    }
  }
  const me = game?.players.find((p) => p.id === game.me)
  const user = me || profile
  return (
    <div
      className={'app ' + (game ? 'playing ' : '') + (motion ? '' : 'still')}
      onClickCapture={(e) => {
        if (sound && e.target.closest('button')) foley()
      }}
    >
      <Backdrop />
      <header>
        {game ? (
          <button className="text-btn" onClick={() => open('leave')}>
            <LogOut />
            Leave
          </button>
        ) : (
          <button className="profile" title="Edit profile" onClick={() => open('profile')}>
            <span className={'avatar ' + (online ? 'online' : '')}>
              <Face n={user.face} />
            </span>
            <span>{user.name}</span>
            <Pencil />
          </button>
        )}
        <nav>
          <button className="text-btn help" onClick={() => open('help')} aria-label="How to play">
            <BookOpen />
            <span>How to Play</span>
          </button>
          <i />
          <button
            className="round"
            aria-label={sound ? 'Mute sound effects' : 'Enable sound effects'}
            title="Sound effects"
            onClick={() => setSound(!sound)}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button className="round" aria-label="Settings" onClick={() => open('settings')}>
            <Settings />
          </button>
        </nav>
      </header>
      {game ? <Table {...{ game, act, me, open, notify, online }} /> : <Home open={open} />}
      {!game && (
        <footer>
          <span>
            <Users />
            5–10 Players
          </span>
          <i />
          <span>
            <Mic />
            Daytime Voice Chat
          </span>
        </footer>
      )}
      {modal && (
        <Modal key={modal} title={titles[modal]} close={close}>
          {['create', 'join', 'solo', 'profile'].includes(modal) && (
            <Setup mode={modal} {...{ profile, save, close, notify }} />
          )}
          {modal === 'help' && <Help />}
          {modal === 'role' && me && (
            <div className="stack">
              <RoleText {...{ me, game }} />
              {game.notes?.length > 0 && <Notes notes={game.notes} />}
              <Deal count={game.players.length} />
            </div>
          )}
          {modal === 'settings' && (
            <div className="stack">
              {[
                [sound, setSound, 'Sound effects'],
                [motion, setMotion, 'Animations'],
              ].map(([v, set, label]) => (
                <button
                  key={label}
                  role="switch"
                  aria-checked={v}
                  className="switch"
                  onClick={() => set(!v)}
                >
                  {label}
                  <i />
                </button>
              ))}
              <p>
                Voice chat is optional. Join it during daytime discussions in a multiplayer game.
                Sound effects don’t affect other players’ voices.
              </p>
            </div>
          )}
          {modal === 'leave' && (
            <div className="stack">
              <p>
                {game?.solo
                  ? 'This will end your solo game.'
                  : game?.phase === 'lobby' || game?.phase === 'end'
                    ? 'You’ll give up your seat at the table.'
                    : 'A bot will take over your seat for the rest of the game.'}
              </p>
              <button className="action primary" onClick={() => act('leave')}>
                Leave room
                <LogOut />
              </button>
            </div>
          )}
        </Modal>
      )}
      {(toast || !online) && (
        <div role="status" className="toast">
          {online ? toast : 'Connecting to server…'}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
