// Reglas de Todi. Funciones puras: reciben un estado y devuelven el siguiente.
export const LETTERS = ['T', 'O', 'D', 'I'] as const
export type Letter = (typeof LETTERS)[number]
export type Board = Record<Letter, number | null>
export const FACES = [1, 2, 3, 4, 5, 6] as const
export const MAX_PLAYERS = 12

export interface Player { id: string; name: string }
export type Phase = 'lobby' | 'numbers' | 'order' | 'play'

export interface Roll {
  n: number // número de tirada, para saber cuándo hay una nueva
  face: number
  letter: Letter | null
  by: Player
  drinker: Player | null
  pending: boolean // salió O y falta elegir quién toma
}

export interface State {
  v: number // versión: la más alta gana
  w: string // quién la escribió, para desempatar igual en todos los celulares
  host: string
  phase: Phase
  board: Board
  mode: 'random' | 'manual' | null
  players: Player[] // en orden de turno; el siguiente está a la derecha
  turn: number
  roll: Roll | null
}

export const emptyBoard = (): Board => ({ T: null, O: null, D: null, I: null })
export const boardReady = (b: Board) => LETTERS.every((l) => b[l] !== null)
export const letterFor = (b: Board, face: number) => LETTERS.find((l) => b[l] === face) ?? null
export const nextEmpty = (b: Board) => LETTERS.find((l) => b[l] === null) ?? null

/** Pone un número en una letra. Si ya estaba en otra, lo mueve: nunca se repite. */
export function place(b: Board, letter: Letter, face: number | null): Board {
  const out = { ...b }
  if (face !== null) for (const l of LETTERS) if (out[l] === face) out[l] = null
  out[letter] = face
  return out
}

/** Entero uniforme entre 0 y max-1, sin sesgo. */
export function randomInt(max: number): number {
  const limit = Math.floor(2 ** 32 / max) * max
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}
export const rollDie = () => randomInt(6) + 1

export function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const newRoom = (host: string): State => ({
  v: 1, w: host, host, phase: 'lobby', board: emptyBoard(), mode: null, players: [], turn: 0, roll: null,
})

export const patch = (s: State, me: string, change: Partial<State>): State => ({ ...s, ...change, v: s.v + 1, w: me })

/** ¿`b` reemplaza a `a`? Todos los celulares llegan a la misma respuesta. */
export const isNewer = (a: State | null, b: State) => !a || b.v > a.v || (b.v === a.v && b.w < a.w)

export const current = (s: State): Player | undefined => s.players[s.turn]
const at = (s: State, i: number) => s.players[(i + s.players.length) % s.players.length]

export const canRoll = (s: State, me: string) => s.phase === 'play' && current(s)?.id === me && !s.roll?.pending

export function roll(s: State, me: string, face: number): State {
  if (!canRoll(s, me)) return s
  const letter = letterFor(s.board, face)
  const drinker =
    letter === 'T' ? at(s, s.turn) : letter === 'D' ? at(s, s.turn + 1) : letter === 'I' ? at(s, s.turn - 1) : null
  const pending = letter === 'O'
  return patch(s, me, {
    roll: { n: (s.roll?.n ?? 0) + 1, face, letter, by: at(s, s.turn), drinker, pending },
    turn: pending ? s.turn : (s.turn + 1) % s.players.length,
  })
}

/** Salió O: quien tiró elige a quién le toca tomar. */
export function choose(s: State, me: string, target: string): State {
  const drinker = s.players.find((p) => p.id === target)
  if (!s.roll?.pending || current(s)?.id !== me || !drinker) return s
  return patch(s, me, { roll: { ...s.roll, drinker, pending: false }, turn: (s.turn + 1) % s.players.length })
}

export function skip(s: State, me: string): State {
  if (s.phase !== 'play') return s
  return patch(s, me, { roll: s.roll && { ...s.roll, pending: false }, turn: (s.turn + 1) % s.players.length })
}

/** Alguien se va. Si era el anfitrión, hereda el primero de `online`. */
export function leave(s: State, me: string, online: string[]): State {
  const i = s.players.findIndex((p) => p.id === me)
  const players = s.players.filter((p) => p.id !== me)
  const heir = players.find((p) => online.includes(p.id))?.id ?? online.find((id) => id !== me)
  const change: Partial<State> = { players, host: s.host === me && heir ? heir : s.host }
  if (s.phase === 'play' && i >= 0) {
    if (players.length < 2) Object.assign(change, { phase: 'lobby', turn: 0, roll: null })
    else {
      change.turn = (i < s.turn ? s.turn - 1 : s.turn) % players.length
      if (i === s.turn && s.roll?.pending) change.roll = { ...s.roll, pending: false }
    }
  }
  return patch(s, me, change)
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sin I, O, 0 ni 1, que se confunden
export const CODE_LENGTH = 5
export const newCode = () => Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
export const cleanCode = (t: string) =>
  [...t.toUpperCase()].filter((c) => ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH)
