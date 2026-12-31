import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from '../src/game.ts'

const P = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }))
// El tablero del dibujo: T=6, O=2, D=1, I=3
const board = { T: 6, O: 2, D: 1, I: 3 }
const play = (over = {}): g.State => ({ ...g.newRoom('a'), phase: 'play', board, players: P, ...over })

test('un número nunca se repite: se mueve de letra', () => {
  let b = g.place(g.emptyBoard(), 'T', 6)
  b = g.place(b, 'O', 6)
  assert.deepEqual(b, { T: null, O: 6, D: null, I: null })
  assert.equal(g.boardReady(b), false)
  assert.equal(g.boardReady(board), true)
})
test('6 = T: toma quien tiró, y pasa el turno', () => {
  const s = g.roll(play(), 'a', 6)
  assert.equal(s.roll?.drinker?.id, 'a'); assert.equal(s.turn, 1)
})
test('1 = D: toma el de la derecha (el siguiente), también al dar la vuelta', () => {
  assert.equal(g.roll(play(), 'a', 1).roll?.drinker?.id, 'b')
  assert.equal(g.roll(play({ turn: 2 }), 'c', 1).roll?.drinker?.id, 'a')
})
test('3 = I: toma el de la izquierda (el anterior), también al dar la vuelta', () => {
  assert.equal(g.roll(play(), 'a', 3).roll?.drinker?.id, 'c')
  assert.equal(g.roll(play({ turn: 1 }), 'b', 3).roll?.drinker?.id, 'a')
})
test('2 = O: el turno espera hasta que quien tiró elija', () => {
  const s = g.roll(play(), 'a', 2)
  assert.equal(s.roll?.pending, true); assert.equal(s.turn, 0)
  assert.equal(g.roll(s, 'a', 6), s) // no puede volver a tirar
  assert.equal(g.choose(s, 'b', 'c'), s) // otro no puede elegir
  const e = g.choose(s, 'a', 'c')
  assert.equal(e.roll?.drinker?.id, 'c'); assert.equal(e.turn, 1)
})
test('4 y 5 no tienen letra: nadie toma', () => {
  for (const f of [4, 5]) { const s = g.roll(play(), 'a', f); assert.equal(s.roll?.letter, null); assert.equal(s.roll?.drinker, null); assert.equal(s.turn, 1) }
})
test('solo tira quien tiene el turno', () => { const s = play(); assert.equal(g.roll(s, 'b', 6), s) })
test('si se va alguien, el turno sigue siendo de quien era', () => {
  assert.equal(g.current(g.leave(play({ turn: 2 }), 'a', ['b', 'c']))?.id, 'c')
  assert.equal(g.current(g.leave(play({ turn: 1 }), 'b', ['a', 'c']))?.id, 'c')
  assert.equal(g.current(g.leave(play({ turn: 2 }), 'c', ['a', 'b']))?.id, 'a')
})
test('si se va el anfitrión, hereda alguien conectado', () => {
  assert.equal(g.leave(play(), 'a', ['c']).host, 'c')
  assert.equal(g.leave(play({ phase: 'lobby', players: [] }), 'a', ['a', 'b']).host, 'b')
})
test('si queda uno solo, vuelven a la sala', () => assert.equal(g.leave(play({ players: P.slice(0, 2) }), 'b', ['a']).phase, 'lobby'))
test('dos cambios a la vez: todos eligen el mismo', () => {
  const s = play(), x = g.patch(s, 'a', { turn: 1 }), y = g.patch(s, 'b', { turn: 2 })
  assert.equal(g.isNewer(x, y), false); assert.equal(g.isNewer(y, x), true)
})
test('el dado es parejo y solo da 1 a 6', () => {
  const c = Array(7).fill(0), N = 60000
  for (let i = 0; i < N; i++) c[g.rollDie()]++
  assert.equal(c[0], 0)
  for (const f of g.FACES) assert.ok(Math.abs(c[f] - N / 6) < 500, `cara ${f}: ${c[f]}`)
})
test('mezclar conserva a todos', () => assert.deepEqual(g.shuffle(P).map((p) => p.id).sort(), ['a', 'b', 'c']))
test('códigos', () => { assert.match(g.newCode(), /^[A-HJ-NP-Z2-9]{5}$/); assert.equal(g.cleanCode(' ab-2 cdef'), 'AB2CD') })
