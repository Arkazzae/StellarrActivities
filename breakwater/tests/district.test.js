import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { WEST, EAST, WIDTH, DEPTH as LENGTH } from '../src/geography.js'
import { M } from '../src/materials.js'
import { SIZE, DEPTH, SCALE } from '../src/world.js'

// Exercise the actual play loop, including the forklift cutout, DDA checks,
// support solver and reset snapshot. Only audio and graphics are substitutes.
const dx = WEST*SCALE
const voices = [], collapses = []
const game = new Game({
  drive() {}, equip() {}, fire() {}, land() {}, spray() {}, step() {},
  voice(...args) { voices.push(args) },
  collapse(count) { collapses.push(count) },
}, () => {}, assert.fail)
game.view = { impact() {}, reset() {}, engine: { cut() {} } }
const { world } = game
const fingerprint=()=>createHash('sha256').update(world.data).digest('hex')
const initial=fingerprint()

test.beforeEach(() => {
  game.reset()
  voices.length = collapses.length = 0
})

function advance(seconds) {
  for (let i=0; i<seconds*90; i++) game.tick(1/90)
}

function approach(key, x, y, z, offset=WEST) {
  Object.assign(game.player, { x:offset+(x+.5)/SCALE, y:y/SCALE, z:(z+.5)/SCALE })
  const button = game.fixtures.nearby(game.player)
  assert.equal(button?.key, key)
  return button
}

test('every static cell in the district has a face-connected path to the ground', () => {
  const data = world.data, plane = SIZE*DEPTH
  // The merged world is sparse. One bit per cell avoids copying 354 MB.
  const seen = new Uint8Array(Math.ceil(data.length/8))
  const stack = []
  function visit(i) {
    if (!data[i] || (seen[i>>3] & (1<<(i&7)))) return
    stack.push(i)
    seen[i>>3] |= 1<<(i&7)
  }
  function flood() {
    let count = 0
    while (stack.length) {
      const i = stack.pop()
      count++
      if (i%SIZE) visit(i-1)
      if (i%SIZE < SIZE-1) visit(i+1)
      if (i%plane >= SIZE) visit(i-SIZE)
      if (i%plane < plane-SIZE) visit(i+SIZE)
      visit(i-plane)
      visit(i+plane)
    }
    return count
  }
  for (let i=0; i<plane; i++) visit(i)
  flood()
  const unsupported = []
  for (let i=0; i<data.length; i++) {
    if (!data[i] || (seen[i>>3] & (1<<(i&7)))) continue
    visit(i)
    unsupported.push({x:i%SIZE,y:Math.floor(i/plane),z:Math.floor(i%plane/SIZE),count:flood()})
  }
  assert.deepEqual(unsupported, [], 'detached groups in initial city')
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
  game.reset()
  assert.equal(world.get(...broken), M.Lamp)
})

test('power plant switch cuts only its own lamps and light channels', () => {
  const button = approach('power',450,0,126)
  const lamp = [dx+428,72,35], lens = [dx+688,39,82]
  const start = game.level.eastStart
  assert.equal(world.get(...lamp), M.Lamp)
  assert.equal(world.get(...lens), M.Lamp)
  game.interact()
  assert.equal(world.get(...button.cell), M.Tail)
  assert.equal(world.get(...lamp), M.Black)
  assert.equal(world.get(...lens), M.Lamp)
  for (let i=0; i<game.level.lights.length; i++)
    assert.equal(game.fixtures.disabled(i), i===start || i===start+1)
  game.interact()
  assert.equal(world.get(...lamp), M.Lamp)
  assert.equal(game.fixtures.disabled(start), false)
  assert.equal(world.get(...button.cell), M.Leaf)
})

test('projector restores the original film colours without repairing a damaged screen', () => {
  const button = approach('projector',698,28,96)
  const sun = [dx+701,35,21], sea = [dx+662,13,21], broken = [dx+663,13,21]
  const start = game.level.eastStart+2
  assert.equal(world.get(...sun), M.Glow)
  assert.equal(world.get(...sea), M.Teal)
  assert.equal(world.get(...broken), M.Teal)
  game.interact()
  assert.equal(world.get(...button.cell), M.Tail)
  for (const cell of [sun,sea,broken]) assert.equal(world.get(...cell), M.Black)
  for (let i=0; i<game.level.lights.length; i++)
    assert.equal(game.fixtures.disabled(i), i===start || i===start+1)
  world.set(...broken,M.Air)
  game.interact()
  assert.equal(world.get(...sun), M.Glow)
  assert.equal(world.get(...sea), M.Teal)
  assert.equal(world.get(...broken), M.Air)
  game.reset()
  assert.equal(world.get(...broken), M.Teal)
  assert.equal(game.fixtures.disabled(start), false)
})

test('the tram bell rings once per press and releases after the chime', () => {
  const button = approach('bell',159,7,436)
  game.interact()
  const heard = voices.length
  assert.ok(voices.some(([type]) => type==='sine'))
  assert.equal(world.get(...button.cell), M.Leaf)
  game.interact()
  assert.equal(voices.length, heard)
  advance(1)
  assert.equal(world.get(...button.cell), M.Tail)
  game.interact()
  assert.ok(voices.length > heard)
  game.reset()
  assert.equal(world.get(...button.cell), M.Tail)
})

test('the hoist releases one engine and remains spent until restart', () => {
  const button = approach('hoist',663,1,448)
  const link = [dx+697,32,462], engine = [dx+698,15,463], winch = [dx+698,35,463]
  assert.equal(world.get(...engine), M.Rubber)
  game.interact()
  assert.equal(button.done, true)
  assert.equal(game.fixtures.nearby(game.player), null)
  assert.equal(world.get(...link), M.Air)
  advance(2)
  assert.ok(game.displaced>0)
  assert.equal(world.get(...winch), M.Yellow)
  assert.equal(world.get(dx+697,29,462), M.Air)
  game.reset()
  assert.equal(world.get(...link), M.Iron)
  assert.equal(world.get(...engine), M.Rubber)
  assert.equal(approach('hoist',663,1,448).active, false)
})

test('Cafe espresso machine steams once per press, then releases the button', () => {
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
  game.reset()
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
const roof = [dx+238,111,113], beacon = [dx+328,150,246]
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

    game.reset()
    assert.equal(game.destroyed + game.displaced, 0)
    assert.equal(world.clusters.length, 0)
    assert.equal(world.get(...button.cell), M.Tail)
    assert.equal(approach(key,x,0,z).active, false)
    advance(1)
    assert.equal(fingerprint(),initial)
  })
}

test('the city includes the western hills and eastern shipyard alongside neighbourhood switches',()=>{
  assert.equal(world.width,WIDTH*SCALE)
  assert.equal(world.depth,LENGTH*SCALE)
  assert.ok(game.level.landmarks.length>=24)
  assert.ok(game.level.landmarks.some(point=>point.x>=EAST*SCALE))
  const button=approach('organ',110,3,801)
  game.interact()
  assert.ok(button.active)
  assert.equal(voices.length,27)
  advance(3.2)
  assert.equal(world.get(...button.cell),M.Tail)
  for(const [key,x,z,count] of [['crane',1044,277,4],['score',803,863,72]]) {
    const control=approach(key,x,0,z)
    const previous=game.destroyed
    game.interact()
    assert.ok(control.done)
    assert.equal(game.destroyed-previous,count)
    advance(2)
    assert.ok(game.displaced>0)
    assert.equal(game.fixtures.nearby(game.player),null)
    game.reset()
    assert.equal(fingerprint(),initial)
  }
})

test('payphones ring another street until its receiver is broken',()=>{
  const handsets=[[124,330],[618,777],[977,1008]]
  for(const [x,z] of handsets) {
    const phone=approach('phone',x,0,z)
    voices.length=0
    game.interact()
    assert.equal(voices.length,11)
    advance(2.5)
    assert.equal(world.get(...phone.cell),M.Tail)
  }
  world.set(dx+627,11,777,M.Air)
  approach('phone',124,0,330)
  voices.length=0
  game.interact()
  assert.equal(voices.length,7)
})

test('damaging one hotel piano key silences just its notes until the city resets',()=>{
  const piano=approach('piano',195,0,89)
  game.interact()
  assert.equal(voices.length,18)
  assert.ok(voices.some(([,hz])=>hz===220*2**(7/12)*1.003))
  advance(3)
  assert.equal(world.get(...piano.cell),M.Tail)
  voices.length=0
  world.set(dx+179,8,83,M.Air)
  game.interact()
  assert.equal(voices.length,14)
  assert.ok(!voices.some(([,hz])=>hz===220*2**(7/12)*1.003))
  game.reset()
  assert.equal(world.get(dx+179,8,83),M.White)
})

test('the dockmaster can sound the horn and a broken console stays broken',()=>{
  const horn=approach('horn',305,0,336,EAST)
  game.interact()
  assert.equal(voices.length,4)
  assert.equal(world.get(...horn.cell),M.Leaf)
  game.interact()
  assert.equal(voices.length,4)
  world.set(...horn.cell,M.Air)
  advance(3)
  assert.equal(world.get(...horn.cell),M.Air)
  assert.equal(game.fixtures.nearby(game.player),null)
})

test('the shipyard hall switch controls its own four channels independently of the hotel',()=>{
  const {firstLight,lamps}=game.level.harbour
  const hall=approach('hall',203,0,210,EAST)
  // The switch shares a jamb with the roller gate. Looking into the
  // opening targets the gate, looking straight at the post targets power.
  assert.equal(game.device().style,'gate')
  Object.assign(game.player,{yaw:0,pitch:-.2})
  assert.equal(game.device(),hall)
  assert.ok(lamps.length)
  game.interact()
  assert.equal(world.get(...hall.cell),M.Tail)
  assert.ok(lamps.every(cell=>world.get(...cell)===M.Black))
  assert.ok(game.level.lamps.every(cell=>world.get(...cell)===M.Lamp))
  for (let i=0; i<game.level.lights.length; i++)
    assert.equal(game.fixtures.disabled(i), i>=firstLight && i<firstLight+4)
  game.interact()
  assert.ok(lamps.every(cell=>world.get(...cell)===M.Lamp))
})
