import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { M } from '../src/materials.js'
import { pose } from '../src/tools.js'

// Only the sound and graphics outputs are substitutes. All interactions use
// the production clock, picking, tools and the repair hall's rear timber door.
const doorView = {x:28.0625,z:7.8,yaw:Math.PI,pitch:0}
function atDoor() {
  const effects = { sprays:[], hits:[], resets:0 }
  const game = new Game({
    drive() {}, equip() {}, swing() {}, collapse() {}, fire() {},
    spray(tool) { effects.sprays.push(tool) },
    impact(tool,id,count) { effects.hits.push({tool,id,count}) },
  }, () => {}, assert.fail)
  game.view = { impact() {}, reset() { effects.resets++ }, engine:{cut() {}} }
  Object.assign(game.player,doorView)
  const advance = steps => {
    for (let i=0; i<steps; i++) game.tick(1/90)
  }
  const equip = tool => {
    game.select(tool)
    advance(30)
    assert.equal(game.tool,tool)
    assert.equal(game.swap,0)
  }
  const press = () => {
    game.attacking = true
    game.startSwing()
    advance(1)
    const {position,rotation} = pose(game.tool,game.camera(false,true))
    assert.ok([...position,...rotation].every(Number.isFinite))
    game.attacking = false
  }
  return {game,effects,advance,equip,press}
}

test('one click lands one timed contact with each demolition tool', () => {
  const {game,effects,advance,equip,press} = atDoor()
  const removed = []
  for (const tool of [0,1,2]) {
    if (tool) {
      game.reset(false)
      Object.assign(game.player,doorView)
    }
    equip(tool)
    assert.equal(game.target().id,M.Wood)
    press()
    assert.equal(game.destroyed,0)
    advance(90)
    assert.equal(game.phase,0)
    assert.ok(game.destroyed > 0)
    assert.equal(game.target(),null)
    assert.deepEqual(effects.hits.splice(0),[{tool,id:M.Wood,count:game.destroyed}])
    removed.push(game.destroyed)
  }
  assert.ok(removed[1] < removed[0] && removed[0] < removed[2])
})

test('torch starts a spreading patch and the extinguisher reaches it from farther away', () => {
  const {game,effects,advance,equip,press} = atDoor()
  equip(3)
  press()
  assert.equal(effects.sprays.at(-1),3)
  assert.equal(game.fire.cells.length,1)
  advance(180)
  assert.equal(effects.sprays.at(-1),-1)
  assert.ok(game.fire.cells.length > 1)
  assert.equal(game.target().id,M.Black)
  game.player.z -= 2
  assert.equal(game.target(),null)
  equip(4)
  assert.equal(game.target().id,M.Black)
  press()
  assert.equal(effects.sprays.at(-1),4)
  assert.equal(game.fire.cells.length,0)
  advance(360)
  assert.equal(game.destroyed,0)
  assert.equal(game.target().id,M.Black)
})

test('burn damage counts toward demolition and restart restores the original yard', () => {
  const {game,effects,advance,equip,press} = atDoor()
  equip(3)
  press()
  advance(450)
  assert.ok(game.destroyed > 0 && game.fire.cells.length > 0)
  game.keys.add('KeyW')
  game.attacking = game.torch = true
  assert.ok(game.camera(false,true).torch)
  game.reset(true)
  assert.equal(effects.resets,1)
  assert.equal(effects.sprays.at(-1),-1)
  assert.equal(game.keys.size,0)
  assert.equal(game.tool,0)
  assert.equal(game.attacking,false)
  assert.equal(game.camera(false,true).torch,false)
  assert.equal(game.contract.sandbox,true)
  advance(90)
  assert.equal(game.destroyed,0)
  assert.equal(game.fire.cells.length,0)
  assert.equal(game.world.particles.length+game.world.clusters.length,0)
  assert.equal(Buffer.compare(game.world.data,game.initial),0)
})

test('restart discards the unfinished fraction of the previous simulation step', () => {
  const {game} = atDoor()
  const step = game.clock.stepSeconds
  game.tick(step*0.75)
  assert.equal(game.time,0)
  game.reset(false)
  game.tick(step*0.75)
  assert.equal(game.time,0)
  game.tick(step*0.25)
  assert.equal(game.time,step)
})

test('the torch opens a small cut through a steel sheet without burning masonry', () => {
  const {game,advance,equip} = atDoor()
  const {world}=game
  world.box(221,0,71,7,18,1,M.Steel)
  world.box(221,0,72,7,18,1,M.Brick)
  equip(3)
  assert.equal(game.target().id,M.Steel)
  game.attacking = true
  advance(7)
  assert.equal(game.destroyed,0)
  advance(54)
  assert.equal(game.target().id,M.Brick)
  assert.ok(game.destroyed>0 && game.destroyed<=5)
  assert.equal(game.fire.cells.length,0)
})

test('the line drops when its pole goes away and reconnects on restart', () => {
  const {game,advance} = atDoor()
  const line = game.cables[0]
  const end = line.nodes.at(-1), start=line.nodes[0]
  const anchor = start.anchor, y = start.y
  advance(60)
  assert.equal(start.y,y)
  game.world.set(...anchor,M.Air)
  advance(90)
  assert.equal(start.anchor,null)
  assert.ok(start.y<y-1)
  assert.equal(end.y,y)
  game.reset(false)
  assert.deepEqual(game.cables[0].nodes[0].anchor,anchor)
})
