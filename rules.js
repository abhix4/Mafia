export const roles = {
  Civilian: 'Listen for contradictions and vote out the Mafia.',
  Detective: 'Investigate one other player each night to learn if they belong to the Mafia.',
  Doctor: 'Protect one player each night from the Mafia. You can choose yourself.',
  Mafia: 'Choose a victim at night. Blend in by day until your team equals the rest.',
}
export const botNames = [
  'Nico',
  'Ruby',
  'Bruno',
  'Frank',
  'Mei',
  'Arthur',
  'Rose',
  'Eddie',
  'Pearl',
  'Jack',
  'Ivy',
  'Otto',
  'Felix',
  'Ada',
  'Leo',
  'Vera',
]
export const minPlayers = 5
export const maxPlayers = 10
export const mafiaCount = (n) => (n < 7 ? 1 : 2)
export function deck(n) {
  return [
    'Doctor',
    'Detective',
    ...Array(mafiaCount(n)).fill('Mafia'),
    ...Array(n - mafiaCount(n) - 2).fill('Civilian'),
  ]
}
export function eligible(actor, target, phase) {
  if (!target.alive || !actor.alive) return false
  if (phase === 'vote' || phase === 'day') return actor.id !== target.id
  if (phase !== 'night') return false
  if (actor.role === 'Mafia') return target.role !== 'Mafia'
  if (actor.role === 'Doctor') return true
  return actor.role === 'Detective' && target.id !== actor.id
}
