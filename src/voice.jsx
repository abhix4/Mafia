import React, { useState, useEffect, useRef } from 'react'
import { Mic, MicOff, PhoneOff } from 'lucide-react'
import { socket, cmd } from './connection'

// One audio element per remote player. Destroying the channel stops all tracks.
function channel(round, onError) {
  let closed = false,
    stream,
    call,
    iceServers
  const audio = new Map(),
    links = new Map()
  function detach(id) {
    const a = audio.get(id)
    if (a) {
      a.pause()
      a.srcObject = null
      a.remove()
      audio.delete(id)
    }
    links.get(id)?.close()
    links.delete(id)
  }
  function play(id, track) {
    if (closed || track.kind !== 'audio') return
    const a = audio.get(id) || document.createElement('audio')
    if (a.srcObject?.getTracks()[0] === track) return
    audio.set(id, a)
    a.srcObject = new MediaStream([track])
    document.body.appendChild(a)
    a.play().catch(() => {
      if (!closed) onError('Audio blocked. Allow audio in your browser and rejoin voice.')
    })
  }
  const signal = (to, data) => socket.emit('signal', { to, data, round })
  function peer(id) {
    if (links.has(id)) return links.get(id)
    const pc = new RTCPeerConnection({ iceServers })
    links.set(id, pc)
    pc.onicecandidate = (e) => {
      if (e.candidate && !closed) signal(id, { candidate: e.candidate })
    }
    pc.ontrack = (e) => play(id, e.track)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && !closed)
        onError('Voice connection failed. Rejoin or use text chat.')
    }
    for (const track of stream.getAudioTracks()) pc.addTrack(track, stream)
    return pc
  }
  const queues = new Map()
  function incoming(msg) {
    if (closed || msg.round !== round || !stream) return
    const { from, data } = msg
    queues.set(
      from,
      (queues.get(from) || Promise.resolve())
        .then(async () => {
          if (closed) return
          const pc = peer(from)
          if (data.description) {
            await pc.setRemoteDescription(data.description)
            if (data.description.type === 'offer') {
              await pc.setLocalDescription(await pc.createAnswer())
              signal(from, { description: pc.localDescription })
            }
          } else if (data.candidate) await pc.addIceCandidate(data.candidate)
        })
        .catch(() => {
          if (!closed) onError('Couldn’t connect to a player. Try rejoining voice.')
        }),
    )
  }
  return {
    async start(provider) {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error('Voice needs HTTPS or localhost and microphone access.')
      if (provider === 'Daily') {
        const { default: Daily } = await import('@daily-co/daily-js')
        if (closed) return
        call = Daily.createCallObject({ videoSource: false })
        call.on('track-started', (ev) => {
          if (ev.participant && !ev.participant.local) play(ev.participant.user_id, ev.track)
        })
        call.on('participant-left', (ev) => detach(ev.participant.user_id))
        const { url, token } = await cmd('voice', 'join', round)
        if (!closed) await call.join({ url, token, startAudioOff: false, startVideoOff: true })
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        })
        if (closed) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        socket.on('signal', incoming)
        const result = await cmd('voice', 'join', round)
        if (closed) return
        iceServers = result.iceServers
        for (const id of result.peers) {
          if (closed) return
          const pc = peer(id)
          await pc.setLocalDescription(await pc.createOffer())
          signal(id, { description: pc.localDescription })
        }
      }
    },
    sync(players) {
      for (const id of [...links.keys(), ...audio.keys()])
        if (!players.some((p) => p.id === id && p.voice)) detach(id)
    },
    mute(value) {
      stream?.getTracks().forEach((t) => {
        t.enabled = !value
      })
      call?.setLocalAudio(!value)
      cmd('voice', value ? 'mute' : 'unmute', round).catch((e) => onError(e.message))
    },
    stop() {
      closed = true
      socket.off('signal', incoming)
      stream?.getTracks().forEach((t) => t.stop())
      call?.destroy().catch(() => {})
      for (const id of [...links.keys(), ...audio.keys()]) detach(id)
    },
  }
}

export function Voice({ game, me, notify }) {
  const current = useRef()
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(false)
  useEffect(
    () => () => {
      current.current?.stop()
      current.current = null
    },
    [],
  )
  useEffect(() => current.current?.sync(game.players), [game.players])
  function leave() {
    current.current?.stop()
    current.current = null
    setJoined(false)
    setBusy(false)
    cmd('voice', 'leave', game.round).catch(() => {})
  }
  async function join() {
    const voice = channel(game.round, notify)
    current.current = voice
    setBusy(true)
    try {
      await voice.start(game.provider)
      if (current.current === voice) {
        setJoined(true)
        setBusy(false)
      }
    } catch (e) {
      if (current.current === voice) {
        leave()
        notify(
          e.name === 'NotAllowedError'
            ? 'Microphone blocked. Allow access or use text chat.'
            : e.message,
        )
      }
    }
  }
  return (
    <div className="voice">
      {!joined ? (
        <button className="text-btn" onClick={busy ? leave : join}>
          <Mic />
          {busy ? 'Cancel connecting' : 'Join voice · Mic on'}
        </button>
      ) : (
        <>
          <button className="text-btn" onClick={() => current.current.mute(me.mic)}>
            {me.mic ? <Mic /> : <MicOff />}
            {me.mic ? 'Mute' : 'Unmute'}
          </button>
          <button className="remove" onClick={leave} title="Leave voice">
            <PhoneOff />
          </button>
        </>
      )}
      <small>{game.players.filter((p) => p.voice).length} in voice</small>
    </div>
  )
}
