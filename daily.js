// Each discussion gets a new private room. The API key stays on the server.
export const useDaily = Boolean(process.env.DAILY_API_KEY)
async function request(path, body, method = 'POST') {
  const res = await fetch('https://api.daily.co/v1/' + path, {
    method,
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Bearer ' + process.env.DAILY_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error('Daily voice service unavailable. You can still use text chat.')
  return res.json()
}
export async function dailyAccess(game, p) {
  const exp = Math.ceil(game.deadline / 1000)
  if (!game.conference) {
    const pending = request('rooms', {
      privacy: 'private',
      properties: {
        exp,
        eject_at_room_exp: true,
        enable_screenshare: false,
        start_video_off: true,
        enable_knocking: false,
        max_participants: 10,
      },
    })
    game.conference = pending
    pending.catch(() => {
      if (game.conference === pending) game.conference = null
    })
  }
  const { url, name } = await game.conference
  const { token } = await request('meeting-tokens', {
    properties: {
      exp,
      eject_at_token_exp: true,
      room_name: name,
      user_id: p.id,
      user_name: p.name,
      start_video_off: true,
      permissions: { canSend: ['audio'] },
    },
  })
  return { url, token }
}
export function closeDaily(game) {
  const pending = game.conference
  game.conference = null
  // Expiration also handles service outages or server shutdown.
  pending?.then(({ name }) => request('rooms/' + name, undefined, 'DELETE')).catch(() => {})
}
