import { io } from 'socket.io-client'
export const socket = io({ autoConnect: false })
export function cmd(type, value, round) {
  if (!socket.connected) return Promise.reject(Error('Reconnecting. Please try again.'))
  return new Promise((resolve, reject) => {
    socket.timeout(14000).emit('command', { type, value, round }, (err, data) => {
      if (err || data?.error) reject(Error(data?.error || 'Server took too long to respond.'))
      else resolve(data)
    })
  })
}
