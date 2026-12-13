import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { buildDistrict } from '../src/district.js'
import { M } from '../src/materials.js'
import { SIZE, SCALE } from '../src/world.js'

// Exercise the actual play loop, including the forklift cutout, DDA checks,
// support solver and reset snapshot. Only audio and graphics are substitutes.
const voices = [], collapses = []
const game = new Game({
  drive() {}, equip() {}, fire() {}, land() {}, spray() {}, step() {},
  voice(...args) { voices.push(args) },
  collapse(count) { collapses.push(count) },
}, () => {}, assert.fail, buildDistrict)
game.view = { impact() {}, reset() {}, engine: { cut() {} } }
const { world } = game

test.beforeEach(() => {
  game.reset(true)
  voices.length = collapses.length = 0
})

function advance(seconds) {
  for (let i=0; i<seconds*90; i++) game.tick(1/90)
}

function approach(key, x, y, z) {
  Object.assign(game.player, { x:(x+.5)/SCALE, y:y/SCALE, z:(z+.5)/SCALE })
  const button = game.fixtures.nearby(game.player)
  assert.equal(button?.key, key)
  return button
}

test('every static cell in the district has a face-connected path to the ground', () => {
  const data = world.data.slice(), plane = SIZE*SIZE
  const stack = []
  function visit(i) {
    if (!data[i]) return
    stack.push(i)
    data[i] = M.Air
  }
  for (let i=0; i<plane; i++) visit(i)
  while (stack.length) {
    const i = stack.pop()
    if (i%SIZE) visit(i-1)
    if (i%SIZE < SIZE-1) visit(i+1)
    if (i%plane >= SIZE) visit(i-SIZE)
    if (i%plane < plane-SIZE) visit(i+SIZE)
    visit(i-plane)
    visit(i+plane)
  }
  const i = data.findIndex(Boolean)
  assert.equal(i, -1, 'unsupported cell at ' + [i%SIZE, Math.floor(i/plane), Math.floor(i%plane/SIZE)])
})

test('hotel switch controls surviving lamps and leaves destroyed ones missing until restart', () => {
  const button = approach('light',254,0,121)
  const [broken,...lamps] = game.level.lamps
  assert.ok(lamps.length > 0)
  assert.equal(world.get(...button.cell), M.Leaf)
  world.set(...broken,M.Air)
  game.interact()
  assert.equal(world.get(...button.cell), M.Tail)
  assert.ok(lamps.every(cell => world.get(...cell) === M.Black))
  game.interact()
  assert.equal(world.get(...button.cell), M.Leaf)
  assert.ok(lamps.every(cell => world.get(...cell) === M.Lamp))
  assert.equal(world.get(...broken), M.Air)
  game.reset(true)
  assert.equal(world.get(...broken), M.Lamp)
})

test('FIKA machine steams once per press, then releases the button', () => {
  const button = approach('coffee',81,1,165)
  game.interact()
  assert.ok(game.fixtures.steam > 0)
  assert.equal(world.get(...button.cell), M.Leaf)
  assert.ok(voices.some(([type]) => type === 'noise'))
  const heard = voices.length
  game.interact()
  assert.equal(voices.length, heard)
  advance(4)
  assert.equal(game.fixtures.steam, 0)
  assert.equal(world.get(...button.cell), M.Tail)
  game.interact()
  assert.ok(game.fixtures.steam > 0)
  game.reset(true)
  assert.equal(game.fixtures.steam, 0)
  assert.equal(world.get(...button.cell), M.Tail)
})

test('the record player plays changing notes, can be silenced and loses power when damaged', () => {
  const button = approach('vinyl',83,1,57)
  game.interact()
  advance(1)
  assert.equal(game.fixtures.music, true)
  assert.equal(world.get(...button.cell), M.Leaf)
  const notes = voices.filter(([type]) => type === 'triangle').map(([,hz]) => hz)
  assert.ok(new Set(notes).size > 1)
  game.interact()
  voices.length = 0
  advance(1)
  assert.equal(voices.length, 0)
  assert.equal(game.fixtures.music, false)
  game.interact()
  advance(.5)
  assert.ok(voices.length)
  world.set(...button.cell,M.Air)
  voices.length = 0
  advance(1)
  assert.equal(game.fixtures.music, false)
  assert.equal(voices.length, 0)
  assert.equal(game.fixtures.nearby(game.player), null)
})

// Observe the roof of the conservatory and the top beacon, away from the
// moving supports. Their final displacement matters, not the frame of impact.
const roof = [238,111,113], beacon = [328,150,246]
for (const [key,x,z,top,other] of [
  ['gallery',177,291,roof,beacon],
  ['tower',277,322,beacon,roof],
]) {
  test(key + ' switch drops only its structure and reset restores the entire district', () => {
    const button = approach(key,x,0,z)
    const intact = world.get(...other)
    assert.notEqual(intact, M.Air)
    assert.notEqual(world.get(...top), M.Air)
    game.interact()
    assert.equal(button.active, true)
    assert.equal(world.get(...button.cell), M.Leaf)
    advance(10)
    assert.equal(button.done, true)
    assert.equal(game.fixtures.nearby(game.player), null)
    assert.ok(game.destroyed > 0 && game.displaced > 0)
    assert.ok(collapses.length > 0)
    assert.equal(world.get(...top), M.Air)
    assert.equal(world.get(...other), intact)

    game.reset(true)
    assert.equal(game.destroyed + game.displaced, 0)
    assert.equal(world.clusters.length, 0)
    assert.equal(world.get(...button.cell), M.Tail)
    assert.equal(approach(key,x,0,z).active, false)
    advance(1)
    assert.equal(Buffer.compare(world.data, game.initial), 0)
  })
}
