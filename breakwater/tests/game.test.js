import test from 'node:test'
import { createHash } from 'node:crypto'
import { EAST } from '../src/geography.js'
import { SCALE } from '../src/world.js'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Coop } from '../src/coop.js'
import { M } from '../src/materials.js'
import { contactPhase, durations, pose } from '../src/tools.js'

// Only the sound and graphics outputs are substitutes. All interactions use
// the production clock, picking, tools and the repair hall's rear timber door.
const doorView = {x:EAST+28.0625,z:7.8,yaw:Math.PI,pitch:0}
const effects = { sprays:[], hits:[], resets:0 }
const game = new Game({
  drive() {}, equip() {}, swing() {}, collapse() {}, fire() {},
  spray(tool) { effects.sprays.push(tool) },
  impact(tool,id,count) { effects.hits.push({tool,id,count}) },
}, () => {}, assert.fail)
game.view = { impact() {}, reset() { effects.resets++ }, engine:{cut() {}} }
const fingerprint = () => createHash('sha256').update(game.world.data).digest('hex')

function atDoor() {
  game.coop = null
  game.notify = () => {}
  game.reset()
  effects.sprays.length = effects.hits.length = effects.resets = 0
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
      game.reset()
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

test('hammer breaks timber and kicks once on the contact tick, then swings through the hole', () => {
  const {game,effects,advance,press} = atDoor()
  const step = Math.ceil(90*durations[0]*contactPhase)
  press()
  advance(step-2)
  assert.equal(effects.hits.length,0)
  assert.equal(game.motion.kick,0)
  advance(1)
  assert.equal(effects.hits.length,1)
  assert.equal(game.resistance,.68)
  assert.ok(game.motion.kick>0)
  assert.equal(game.camera(false,false,0).pitch,doorView.pitch)
  advance(60)
  assert.equal(game.target(),null)
  press()
  advance(step)
  assert.equal(game.resistance,0)
  assert.equal(effects.hits.length,1)
})

test('hammer strikes on aim, carries a miss through and rebounds off a solid surface', () => {
  const at = (phase,resistance) => pose(0,{phase,resistance})
  const contact = at(contactPhase,0)
  assert.deepEqual(pose(0,{phase:contactPhase,resistance:1,walk:1,speed:5,swayX:.4,swayY:.3,time:1}),contact)
  const before = at(contactPhase-.001,0), after = at(contactPhase+.001,0)
  for (let i=0;i<3;i++) {
    const change = contact.position[i]-before.position[i]
    assert.ok(Math.abs((after.position[i]-contact.position[i])/change-1)<.05)
  }
  assert.ok(at(.5,0).position[0]<0)
  assert.ok(at(.5,1).position[0]>0)
  assert.deepEqual(at(1,1),at(0,0))
  assert.deepEqual(at(1,0),at(0,0))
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
  const initial=fingerprint()
  equip(3)
  press()
  advance(450)
  assert.ok(game.destroyed > 0 && game.fire.cells.length > 0)
  game.keys.add('KeyW')
  game.attacking = game.torch = true
  assert.ok(game.camera(false,true).torch)
  game.reset()
  assert.equal(effects.resets,1)
  assert.equal(effects.sprays.at(-1),-1)
  assert.equal(game.keys.size,0)
  assert.equal(game.tool,0)
  assert.equal(game.attacking,false)
  assert.equal(game.camera(false,true).torch,false)
  advance(90)
  assert.equal(game.destroyed,0)
  assert.equal(game.fire.cells.length,0)
  assert.equal(game.world.particles.length+game.world.clusters.length,0)
  assert.equal(fingerprint(),initial)
})

test('restart discards the unfinished fraction of the previous simulation step', () => {
  const {game} = atDoor()
  const step = game.clock.stepSeconds
  game.tick(step*0.75)
  assert.equal(game.time,0)
  game.reset()
  game.tick(step*0.75)
  assert.equal(game.time,0)
  game.tick(step*0.25)
  assert.equal(game.time,step)
})

test('the torch opens a small cut through a steel sheet without burning masonry', () => {
  const {game,advance,equip} = atDoor()
  const {world}=game
  world.box(EAST*SCALE+221,0,71,7,18,1,M.Steel)
  world.box(EAST*SCALE+221,0,72,7,18,1,M.Brick)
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
  const index = game.cables.findIndex(c=>c.nodes[0].anchor[0]>=EAST*SCALE)
  assert.ok(index>=0)
  const line = game.cables[index]
  const end = line.nodes.at(-1), start=line.nodes[0]
  const anchor = start.anchor, y = start.y
  advance(60)
  assert.equal(start.y,y)
  game.world.set(...anchor,M.Air)
  advance(90)
  assert.equal(start.anchor,null)
  assert.ok(start.y<y-1)
  assert.equal(end.y,y)
  game.reset()
  assert.deepEqual(game.cables[index].nodes[0].anchor,anchor)
})

function guestAtSwitch(t) {
  const {game,advance} = atDoor()
  let now = 10000, connected = true
  t.mock.method(performance,'now',()=>now)
  const notifications = []
  game.notify = text=>notifications.push(text)
  const net = game.coop = new Coop({
    context:{me:{id:'guest'}}, now:()=>now, on:()=>()=>{},
    seats:{get:()=>['host','guest']}, host:{get:()=>'host'},
    participants:{get:()=>[{id:'host',connected:true},{id:'guest',connected}]},
    connection:{get:()=>connected?'connected':'reconnecting'},
  },{})
  net.round = 1
  net.lastFrame = now
  net.replaying = true
  Object.assign(game.player,{x:EAST+203.5/SCALE,z:210.5/SCALE,yaw:0,pitch:-.2})
  const device = game.fixtures.nearby(game.player)
  assert.equal(device?.key,'hall')
  return {game,net,advance,device,notifications,disconnect:()=>{connected=false},delay:ms=>{now+=ms}}
}

test('one switch press during guest catch-up submits once when the same round is ready', t => {
  const {game,net,advance,device,notifications,delay} = guestAtSwitch(t)
  game.interact()
  game.interact()
  advance(3)
  assert.equal(net.outbox.length,0)
  delay(300)
  net.replaying = false
  advance(5)
  assert.deepEqual(net.outbox.map(ray=>ray[0]),[5])
  assert.equal(device.active,false,'the guest waits for the host to apply the action')
  assert.deepEqual(notifications,[])
})

test('a pending switch press expires once even if E is pressed again while syncing', t => {
  const {game,net,advance,notifications,delay} = guestAtSwitch(t)
  game.interact()
  delay(400)
  game.interact()
  delay(201)
  advance(3)
  net.replaying = false
  advance(3)
  assert.equal(net.outbox.length,0)
  assert.equal(notifications.length,1)
  assert.match(notifications[0],/Press E again/)
  game.interact()
  assert.equal(net.outbox.length,1)
})

test('leaving the switch, losing the connection or changing round cancels a deferred press', t => {
  const {game,net,advance,notifications,disconnect} = guestAtSwitch(t)
  for (const cancel of [()=>{game.player.z+=5}, ()=>{net.round++}, ()=>{net.boot++}, disconnect]) {
    game.player.z = 210.5/SCALE
    net.replaying = true
    game.interact()
    cancel()
    net.replaying = false
    advance(2)
    assert.equal(net.outbox.length,0)
    assert.equal(game.pendingUse,null)
  }
  assert.deepEqual(notifications,[])
})
