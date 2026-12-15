import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Doors } from '../src/doors.js'
import { Player } from '../src/player.js'
import { M } from '../src/materials.js'
import { World, SCALE } from '../src/world.js'
import { frame } from '../src/harbour.js'

const walk=new Set(['KeyW']), idle=new Set()
function approach(d,side=1,distance=10,u=(d.w-1)/2) {
  return new Player({
    x:(d.x+.5+u*d.c+distance*side*d.s)/SCALE, y:d.y/SCALE,
    z:(d.z+.5-u*d.s+distance*side*d.c)/SCALE, yaw:Math.atan2(-d.s*side,d.c*side),
  })
}

function settle(game) {
  for(let i=0;i<400 && game.doors.moving.size;i++) game.doors.step(game,1/90)
  assert.equal(game.doors.moving.size,0)
}

test('every installed entrance can be opened, walked through and closed from either side',()=>{
  const game=new Game({drive(){},fire(){},spray(){}},()=>{},assert.fail)
  const {world,doors}=game
  assert.ok(doors.items.length>=131)
  const motions=new Set()
  for(const d of doors.items) {
    const name=[d.style,d.x,d.y,d.z].join(' ')
    const size=d.w*d.h
    assert.equal(d.cells.size,size,name+' has a clear opening')
    for(const side of [-1,1]) {
      const depth=p=>((p.x*SCALE-d.x-.5)*d.s+(p.z*SCALE-d.z-.5)*d.c)*side
      const offsets=Array.from({length:d.w-5},(_,k)=>k+2.5)
      offsets.sort((a,b)=>Math.abs(a-d.w/2)-Math.abs(b-d.w/2))
      let crossed=false
      // Some buildings have a banister, raised pavement or a lowered
      // landing. Look for an actual standing approach to the entrance.
      outer:for(const distance of [9,6,4]) for(const u of offsets) {
        const p=game.player=approach(d,side,distance,u)
        for(let i=0;i<24;i++) p.step(world,idle,1/90)
        if(!p.grounded || game.device()!==d) continue
        game.interact()
        settle(game)
        assert.ok(d.active,name+' opens')
        motions.add(d.gate?'roll':d.swing?'hinge':'slide')
        for(let i=0;i<55 && depth(p)>-4;i++) p.step(world,walk,1/90)
        crossed=depth(p)<-3
        game.player=approach(d,side,distance,u)
        assert.equal(game.device()===d,true,name+' can be closed')
        game.interact()
        settle(game)
        assert.equal(d.step,0,name)
        assert.equal(d.cells.size,size,name)
        if(crossed) break outer
      }
      assert.ok(crossed,name+' from '+side)
    }
  }
  assert.deepEqual(motions,new Set(['roll','hinge','slide']))
})

function setup(style='wood',width=11) {
  const world=new World(64,64)
  frame(world,[]).door(16,0,31,width,20,style)
  const doors=new Doors(world), d=doors.items[0]
  world.track()
  const player=approach(d)
  const game={world,doors,player,replaying:true}
  function toggle() {
    assert.equal(doors.nearby(player)===d,true)
    assert.ok(doors.use(game,d,player.eye))
    settle(game)
  }
  return {game,world,d,player,doors,toggle}
}

test('a hinged leaf blocks the player, swings away, and keeps missing boards after closing',()=>{
  const {game,world,d,player,doors,toggle}=setup()
  for(let i=0;i<60;i++) player.step(world,walk,1/90)
  assert.ok(player.z>=4.27)
  const hit=world.ray(player.eye,player.dir,2)
  assert.ok(world.hit(hit,1)>0)
  assert.equal(world.ray(player.eye,player.dir,2),null)
  assert.ok(doors.use(game,d,player.eye))
  doors.step(game,.21)
  assert.ok(d.step>0 && d.step<d.travel)
  settle(game)
  assert.equal(d.swing,-1)
  assert.ok(world.get(16,5,21))
  toggle()
  assert.equal(world.get(16,5,21),M.Air)
  assert.equal(world.ray(player.eye,player.dir,2),null)
  assert.ok(world.get(16,5,31))
  world.restore()
  doors.reset()
  assert.equal(world.ray(player.eye,player.dir,2).id,hit.id)
})

test('shattered glazing and cut shutter slats stay missing through a full cycle',()=>{
  for(const style of ['shop','glass','gate','barn','steel']) {
    const {d,world,toggle}=setup(style,24)
    const cell=[20,13,31]
    assert.ok(world.get(...cell))
    world.set(...cell,0)
    toggle()
    assert.equal(world.get(22,5,31),0)
    toggle()
    assert.equal(world.get(...cell),0)
    assert.ok(world.get(21,13,31))
    assert.equal(d.active,false)
  }
})

test('a gate reverses for a person or parked car and leaves rubble in place',()=>{
  for(const obstruction of ['car','person','rubble']) {
    const {d,world,doors,player,game,toggle}=setup('gate',28)
    toggle()
    assert.ok(doors.use(game,d,player.eye))
    if(obstruction==='person') player.z=31.5/SCALE
    if(obstruction==='car') world.reserved=(x,y,z)=>x===20 && y<11 && z===31
    if(obstruction==='rubble') world.set(23,1,31,M.Brick)
    settle(game)
    assert.equal(d.step,d.travel,obstruction)
    assert.equal(world.get(23,1,31),obstruction==='rubble'?M.Brick:M.Air)
  }
})

test('a wall hides the prompt, a destroyed door cannot be recalled and restart cancels movement',()=>{
  const {doors,d,world,player,game}=setup()
  world.box(16,0,36,11,20,1,M.Brick)
  assert.equal(doors.nearby(player),null)
  world.box(16,0,36,11,20,1,M.Air)
  world.box(16,0,31,11,20,1,M.Air)
  assert.equal(doors.nearby(player),null)
  world.restore()
  assert.ok(doors.use(game,d,player.eye))
  doors.step(game,.18)
  world.restore()
  doors.reset()
  assert.equal(d.active,false)
  assert.equal(doors.moving.size,0)
  assert.equal(d.cells.size,220)
  assert.ok(world.ray(player.eye,player.dir,2))
})

test('in co-op a closing door pushes a local bystander aside without moving them upstairs',()=>{
  const {game,player,world,doors,d,toggle}=setup('glass',20)
  toggle()
  game.coop={}
  game.replaying=false
  game.sound={}
  assert.ok(doors.use(game,d,player.eye,false))
  player.z=31.5/SCALE
  settle(game)
  assert.equal(d.step,0)
  assert.ok(Math.abs(player.z*SCALE-31.5)>=2.7)
  assert.equal(player.y,0)
  assert.ok(world.get(25,10,31))
})
