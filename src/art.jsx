import React, { useRef, useEffect } from 'react'

// Distressed print, drawn at high resolution once the local display font loads.
export function Title() {
  const ref = useRef()
  useEffect(() => {
    document.fonts.load('400 380px Anton').then(() => {
      if (!ref.current) return
      const canvas = ref.current,
        c = canvas.getContext('2d')
      c.font = '380px Anton'
      const m = c.measureText('MAFIA')
      c.scale(
        1200 / (m.actualBoundingBoxRight + m.actualBoundingBoxLeft),
        400 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent),
      )
      c.fillStyle = '#f7ecda'
      c.fillText('MAFIA', m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
      c.resetTransform()
      c.globalCompositeOperation = 'destination-out'
      let n = 1931
      function random() {
        n = (n * 16807) % 2147483647
        return n / 2147483647
      }
      for (let i = 0; i < 46000; i++) {
        const x = random() * 1200,
          y = random() * 400
        c.globalAlpha = random() * 0.45
        c.fillRect(x, y, random() * 3, random() * 3)
        if (i < 1450) {
          c.globalAlpha = random() * 0.9
          for (let j = 0; j < 10; j++)
            c.fillRect(x + random() * 8, y + random() * 7, random() * 4, random() * 3)
        }
        if (i < 90) {
          c.globalAlpha = random() * 0.55
          for (let j = 0; j < 80; j++)
            c.fillRect(x - j * 0.4 + random(), y + j + random(), random() * 2, random() * 2)
        }
      }
    })
  }, [])
  return (
    <h1 aria-label="Mafia">
      <canvas width="1200" height="400" ref={ref}>
        MAFIA
      </canvas>
    </h1>
  )
}

export function Face({ n = 0 }) {
  return (
    <span
      aria-hidden="true"
      className="face"
      style={{
        backgroundPosition: ((n % 4) * 100) / 3 + '% ' + (Math.floor(n / 4) * 100) / 3 + '%',
      }}
    />
  )
}

const motes = Array.from({ length: 42 }, () => ({
  left: Math.random() * 100 + '%',
  top: Math.random() * 98 + '%',
  animationDelay: -Math.random() * 12 + 's',
  animationDuration: 6 + Math.random() * 9 + 's',
  width: 1 + Math.random() * 3 + 'px',
}))
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      {motes.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  )
}

// Brief filtered noise for tactile button presses and phase changes.
let audio
export function foley(phase = false) {
  try {
    if (!window.AudioContext) return
    audio ||= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    const duration = phase ? 0.32 : 0.075
    const buffer = audio.createBuffer(1, audio.sampleRate * duration, audio.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * Math.exp((-6 * i) / data.length)
    const noise = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      gain = audio.createGain()
    filter.type = 'lowpass'
    filter.frequency.value = phase ? 400 : 1700
    gain.gain.value = phase ? 0.65 : 0.19
    noise.buffer = buffer
    noise.connect(filter).connect(gain).connect(audio.destination)
    noise.start()
  } catch {
    /* Audio is optional. */
  }
}
