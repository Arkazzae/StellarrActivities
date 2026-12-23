import { Doors } from '../src/doors.js'
import { frame } from '../src/harbour.js'
import { Earth } from '../src/earth.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Coop } from '../src/coop.js'
import { sites } from '../src/sites.js'
import { checkpoint, encodeRay, restore, validRay } from '../src/codec.js'
import { World, SCALE } from '../src/world.js'
import { Fire } from '../src/fire.js'
import { M } from '../src/materials.js'
import { WIDTH, DEPTH, EAST, WEST, WATERFRONT, QUAY, shore } from '../src/geography.js'

const pose = {x:WEST+3,y:0,z:4,yaw:0,pitch:0,tool:0,phase:.2,torch:true,crouched:false,paused:false,using:false}
const action = (tool,x=pose.x)=>({tool,eye:[x,1.5,4],dir:[0,0,-1]})

// Only the SDK is substituted. Frames are serialized and delivered manually
// so a whole window of messages can be dropped, duplicated or reversed.
class Room {
  now = 100000
  leader = 'a'
  state = {}
  seats = []
  people = new Map()
  queue = []
  writes = 0
  watchers = new Set()
  join(id,callbacks={},site) {
    if (!this.seats.includes(id) && this.seats.length < 4) this.seats.push(id)
    const p = {id,connected:true,name:'Player '+id,pose:{...pose},log:[],tick:0,resets:0,replay:0}
    this.people.set(id,p)
    const session = {
      context:{me:{id}},now:()=>this.now,
      connection:{get:()=>p.connected?'connected':'reconnecting'},
      host:{get:()=>this.leader},participants:{get:()=>[...this.people.values()]},
      seats:{get:()=>this.seats,claim:async()=>{if (this.seats.length < 4) this.seats.push(id)}},
      state:{get:()=>structuredClone(this.state),set:async patch=>{
        assert.equal(id,this.leader)
        this.writes++
        Object.assign(this.state,structuredClone(patch))
        for (const watch of [...this.watchers]) watch(structuredClone(this.state))
      },subscribe:watch=>{ this.watchers.add(watch); return ()=>this.watchers.delete(watch) }},
      on:(kind,cb)=>{ p.receive = cb; return ()=>{p.receive = null} },
      send:(kind,data,options)=>{
        assert.ok(options.latest)
        assert.ok(Buffer.byteLength(JSON.stringify(data)) < 65536)
        for (const to of this.people.keys()) {
          if (to !== id && (!options.to || options.to === to))
            this.queue.push({from:id,to,data:JSON.parse(JSON.stringify(data))})
        }
        return true
      }
    }
    p.coop = new Coop(session,{
      step(dt,actions,replay) {
        assert.equal(dt,1/90)
        p.tick++
        if (replay) p.replay++
        for (const a of actions) p.log.push({tick:p.tick,...a})
        callbacks.step?.(dt,actions)
      },
      reset() {
        p.log.length = p.tick = 0
        p.resets++
        callbacks.reset?.()
      },
      travel(map) { p.map = map },
    },site)
    return p
  }

  send({from,to,data}) { this.people.get(to)?.receive?.(data,{from}) }
  run(frames=1,delivery=frames=>frames) {
    for (let i=0;i<frames;i++) {
      this.now += 1000/30
      for (const p of this.people.values()) p.coop.update(1/30,p.pose)
      for (const packet of delivery(this.queue.splice(0))) this.send(packet)
    }
  }

  catchUp(host,guest) {
    for (let i=0;i<90 && guest.tick !== host.tick;i++) {
      this.now += 1000/30
      host.coop.update(0,host.pose)
      guest.coop.update(1/30,guest.pose)
      for (const packet of this.queue.splice(0)) this.send(packet)
    }
    assert.equal(guest.tick,host.tick)
    assert.deepEqual(guest.log,host.log)
  }
}

test('host orders concurrent edits once despite gaps, reordering and duplicate input',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b'), c = room.join('c')
  assert.equal(b.coop.ready,false)
  b.pose.crouched = true
  room.run(5)
  assert.ok(a.coop.host && b.coop.ready && c.coop.ready)
  assert.equal(a.coop.count,3)
  assert.deepEqual(a.coop.peers.get('b'),{...b.pose,id:'b',name:'Player b',slot:1})
  assert.equal(c.coop.peers.get('b').crouched,true)
  const lost = []
  let produced = 0
  for (let i=0;i<60;i++) {
    if (i%5===0) for (const peer of [c,b,a]) {
      assert.ok(peer.coop.submit(action(i%7)))
      produced++
    }
    room.run(1,packets=>{
      if (i%11 < 5) { lost.push(...packets); return [] }
      return [...packets.reverse(),...lost.splice(0).reverse(),...packets]
    })
  }
  room.run(12)
  assert.equal(a.log.length,produced)
  assert.deepEqual(b.log,a.log)
  assert.deepEqual(c.log,a.log)
  assert.equal(b.coop.outbox.length,0)
  assert.equal(room.writes,1)
})

test('paused poses still participate in shared fire, rubble and voxel simulation',()=>{
  const offset = WEST*SCALE
  function scene() {
    const world = new World(offset+64,64), fire = new Fire(world)
    world.box(offset+4,0,14,48,20,3,M.Wood)
    return {world,fire,step(dt,actions) {
      for (const a of actions) {
        const hit = world.ray(a.eye,a.dir,4)
        if (a.tool===3) fire.ignite(hit)
        else if (hit) world.hit(hit,a.tool)
      }
      world.step(dt)
      fire.step(dt)
    }}
  }
  const room = new Room(), host = scene(), guest = scene()
  const a = room.join('a',host), b = room.join('b',guest)
  a.pose.paused = true
  room.run(6)
  assert.equal(b.coop.peers.get('a').paused,true)
  b.coop.submit(action(3,WEST+2))
  room.run(300)
  assert.ok(host.fire.cells.length > 1)
  b.coop.submit(action(0,WEST+4))
  room.run(132)
  room.catchUp(a,b)
  assert.equal(a.log.length,2)
  assert.equal(host.world.get(offset+32,12,16),M.Air)
  assert.deepEqual(host.world.data,guest.world.data)
  assert.equal(host.world.seed,guest.world.seed)
  assert.deepEqual(host.fire.cells,guest.fire.cells)
  assert.deepEqual(host.world.clusters.map(c=>[c.id,c.x,c.y,c.z,c.q]),guest.world.clusters.map(c=>[c.id,c.x,c.y,c.z,c.q]))
})

test('a guest at the last shipyard voxel can edit it and a late joiner replays the checkpoint',()=>{
  const edge = WIDTH*SCALE-1
  const x = (edge+.5)/SCALE
  function quay() {
    // One row of real chunks is enough to test the eastern boundary.
    const world = new World(WIDTH*SCALE,32)
    world.set(edge,12,16,M.Wood)
    return {world,step(dt,actions) {
      for (const a of actions) {
        const hit = world.ray(a.eye,a.dir,2)
        assert.equal(world.hit(hit,a.tool),1)
      }
    }}
  }
  const room = new Room(), host = quay(), guest = quay()
  const a = room.join('a',host), b = room.join('b',guest)
  b.pose.x = x
  b.pose.z = 3
  room.run(5)
  assert.equal(a.coop.peers.get('b').x,x)
  const eye = [x,1.5625,3]
  assert.ok(b.coop.submit({...action(0),eye}))
  room.run(7)
  assert.deepEqual(a.log[0].eye,eye)
  assert.deepEqual(a.log,b.log)
  room.state.bw = checkpoint(a.coop.round,a.tick,a.coop.events)
  assert.deepEqual(restore(room.state.bw).events,a.coop.events)
  const late = quay(), c = room.join('c',late)
  room.run(8)
  assert.deepEqual(c.log,a.log)
  for (const {world} of [host,guest,late]) assert.equal(world.get(edge,12,16),M.Air)
})

test('the shore is inclusive, but sea and off-map origins cannot enter the journal',()=>{
  const ray = (x,z)=>encodeRay({...action(0),eye:[x,1,z]})
  assert.ok(ray(EAST,DEPTH))
  assert.ok(ray(WATERFRONT,DEPTH))
  assert.ok(ray(WATERFRONT-2.5,96))
  assert.ok(ray(WIDTH,QUAY))
  for (const [x,z] of [[WIDTH+.0001,0],[WEST,DEPTH+.0001],[WATERFRONT+.0001,QUAY+.0001],
    [WIDTH,DEPTH],[-.0001,0],[WEST,-.0001]]) assert.equal(ray(x,z),null)
  const wet = ray(WIDTH,QUAY)
  wet[3]++
  assert.equal(validRay(wet),false)
  assert.equal(checkpoint(1,1,[[1,'a',...wet]]),null)
  const room = new Room(), a = room.join('a'), b = room.join('b')
  Object.assign(b.pose,{x:WIDTH,z:QUAY+.1})
  room.run(5)
  assert.equal(a.coop.peers.has('b'),false)
  // A forged packet may carry a legal position and a separate invalid ray.
  const dry = {...b.pose,z:QUAY}
  a.receive({round:a.coop.round,boot:b.coop.boot,seq:999,first:1,have:0,pose:dry,
    rays:[wet,ray(WIDTH,QUAY)]},{from:'b'})
  room.run(3)
  assert.deepEqual(a.log.map(entry=>entry.eye),[[WIDTH,1,QUAY]])
})

test('the western park accepts land at a shoreline step without rounding an edit into the sea',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b')
  const z = .25-.0001, x = shore(z)
  assert.ok(x<shore(.25))
  Object.assign(b.pose,{x,z,y:2})
  room.run(5)
  assert.equal(a.coop.peers.get('b').x,x)
  const edit = {...action(1),eye:[x,3.5,z]}
  assert.equal(b.coop.submit({...edit,eye:[x,3.5,.25]}),false)
  assert.equal(b.coop.submit({...edit,eye:[x-.0001,3.5,z]}),false)
  assert.ok(b.coop.submit(edit))
  room.run(7)
  assert.deepEqual(a.log[0].eye,[x,3.5,.25-1/384])
  assert.deepEqual(a.log,b.log)
  assert.deepEqual(restore(checkpoint(1,a.tick,a.coop.events)).events,a.coop.events)
})

test('late join recovers overlapping pages without advancing past half a tick; reloading the same seat works',()=>{
  const room = new Room(), a = room.join('a')
  room.run()
  for (let i=0;i<3;i++) {
    for (let n=0;n<100;n++) assert.ok(a.coop.submit(action(n%7)))
    room.run()
  }
  assert.equal(a.log.length,300)
  let b = room.join('b')
  room.run(1)
  assert.equal(b.coop.ready,false)
  room.run(1)
  assert.equal(b.log.length,0)
  room.run(35)
  assert.equal(b.coop.ready,true)
  assert.deepEqual(b.log,a.log)
  assert.ok(b.replay > 0)
  b.coop.close()
  assert.equal(b.receive,null)
  b = room.join('b')
  room.run(35)
  assert.equal(b.coop.ready,true)
  assert.deepEqual(b.log,a.log)
})

test('reset invalidates in-flight rays, and only the seated current host may reset',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b')
  room.run(5)
  assert.equal(b.coop.reset(),false)
  b.coop.submit(action(2))
  const stale = []
  room.run(3,packets=>{ stale.push(...packets); return [] })
  assert.equal(a.coop.reset(),true)
  room.run(6)
  stale.forEach(m=>room.send(m))
  room.run(3)
  assert.equal(a.resets,1)
  assert.equal(b.resets,1)
  assert.equal(a.log.length+b.log.length,0)
  assert.equal(b.coop.outbox.length,0)
  assert.ok(b.coop.submit(action(5)))
  room.run(6)
  assert.equal(a.log.length,1)
  assert.deepEqual(a.log,b.log)
})

test('disconnected host freezes guests, promotion continues confirmed history, spectator claims vacancy',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b'), c = room.join('c')
  room.join('d')
  const e = room.join('e')
  room.run(5)
  assert.equal(e.coop.slot,-1)
  assert.equal(e.coop.submit(action(0)),false)
  assert.deepEqual([...a.coop.peers.values()].map(p=>p.slot),[1,2,3])
  assert.ok(c.coop.submit(action(5)))
  room.run(9)
  a.connected = false
  room.run()
  const tick = b.tick
  room.run(5)
  assert.equal(b.tick,tick)
  assert.equal(b.coop.ready,false)
  assert.equal(b.coop.peers.has('a'),false)
  room.seats.shift()
  room.leader = 'b'
  room.run(12)
  assert.ok(b.coop.host && b.coop.ready)
  assert.equal(e.coop.slot,3)
  assert.equal(e.coop.ready,true)
  assert.equal(b.log.length,1)
  assert.equal(c.resets,0)
  assert.equal(c.coop.submit(action(6)),true)
  room.run(10)
  assert.equal(b.log.length,2)
  assert.deepEqual(b.log,c.log)
  assert.deepEqual(b.log,e.log)
})

test('host can restore confirmed history after a page reload',async()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b')
  room.run(5)
  await Promise.resolve()
  await Promise.resolve()
  b.coop.submit(action(3))
  room.run(155)
  assert.equal(restore(room.state.bw).events.length,1)
  a.coop.close()
  const restarted = room.join('a')
  room.run(12)
  assert.ok(restarted.replay > 0)
  assert.deepEqual(restarted.log,a.log)
  assert.deepEqual(b.log,a.log)
})

test('the host takes the whole room to another map and a late guest finds it there',async()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b')
  room.run(5)
  b.coop.submit(action(3))
  room.run(20)
  assert.equal(await b.coop.travel('mole'),false,'only the host may choose')
  assert.equal(await a.coop.travel('nowhere'),false)
  assert.equal(await a.coop.travel('mill'),false)
  assert.ok(await a.coop.travel('mole'))
  assert.deepEqual([a.map,b.map],['mole','mole'])
  assert.equal(room.state.bw.map,'mole')
  assert.equal(room.watchers.size,0)

  // Everyone loads a new page. One of them still has the old city open.
  const [host,guest] = ['a','b'].map(id=>room.join(id,{},sites.mole)), late = room.join('c')
  room.run(12)
  assert.ok(host.coop.ready && guest.coop.ready)
  assert.equal(late.coop.ready,false)
  guest.coop.submit({tool:2,eye:[3,1.5,4],dir:[0,0,-1]})
  host.pose = guest.pose = {...pose,x:3}
  room.run(20)
  assert.equal(host.log.length,1)
  assert.deepEqual(guest.log,host.log)
  assert.equal(late.log.length,0)
  // The next save tells the straggler where the others are.
  room.run(160)
  assert.equal(late.map,'mole')
})

test('invalid inputs never enter the journal or select another SDK identity',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b')
  room.run(4)
  assert.equal(a.coop.submit(action(0,Infinity)),false)
  assert.equal(b.coop.submit(action(72)),false)
  assert.equal(b.coop.submit({...action(0),dir:[0,0,0]}),false)
  const ray = encodeRay(action(3))
  assert.equal(validRay([3,5,5,5,null,0,-32767]),false)
  const message = {round:a.coop.round,boot:b.coop.boot,seq:999,first:1,have:0,id:'a',pose,
    rays:[null,[1],[72,...ray.slice(1)],encodeRay(action(2,95)),ray]}
  a.receive(message,{from:'outsider'})
  a.receive(message,{from:'b'})
  room.run(3)
  assert.deepEqual(a.log.map(({id,tool})=>[id,tool]),[['b',3]])
})

test('held vehicle buttons are ordered, and only the host releases departed drivers once',()=>{
  const room = new Room(), a = room.join('a'), b = room.join('b'), c = room.join('c')
  room.run(5)
  assert.equal(a.coop.submit(action(72)),false)
  for (const tool of [7,9,13,71,8,9]) assert.equal(b.coop.submit(action(tool)),true)
  c.coop.submit(action(7))
  room.run(8)
  assert.deepEqual(a.log.filter(e=>e.id==='b').map(e=>e.tool),[7,9,13,71,8,9])
  b.connected = false
  room.run(8)
  assert.deepEqual(a.log.filter(e=>e.tool===72).map(e=>e.id),['b'])
  assert.deepEqual(c.log,a.log)
  const d = room.join('d')
  room.run(10)
  assert.deepEqual(d.log,a.log)
  assert.deepEqual(restore(checkpoint(1,a.tick,a.coop.events)).events,a.coop.events)
})

test('new equipment and remote beams survive late join without becoming driver inputs',()=>{
  const room=new Room(), a=room.join('a'), b=room.join('b'), c=room.join('c')
  room.run(5)
  for (const slot of [5,6,7,8,9]) {
    b.pose.tool=slot
    b.pose.using=slot>=6 && slot<=8
    room.run(3)
    assert.equal(a.coop.peers.get('b').tool,slot)
    assert.equal(a.coop.peers.get('b').using,b.pose.using)
  }
  for (const tool of [74,75,76,77,78]) assert.ok(b.coop.submit(action(tool)))
  for (const tool of [79,80]) assert.ok(c.coop.submit(action(tool)))
  assert.ok(c.coop.submit(action(74,95))) // host rejects an origin too far from the pose
  assert.equal(c.coop.submit(action(81)),false)
  room.run(16)
  // Heavy cuts exhaust one sender's burst budget. The other player
  // can keep working while the remaining commands are acknowledged.
  assert.deepEqual(a.log.filter(e=>e.id==='b').map(e=>e.tool),[74,75,76,77,78])
  assert.deepEqual(a.log.filter(e=>e.id==='c').map(e=>e.tool),[79,80])
  const state=checkpoint(1,a.tick,a.coop.events)
  assert.deepEqual(restore(state).events,a.coop.events)
  assert.equal(restore({...state,format:5}),null)
  const d=room.join('d')
  room.run(10)
  assert.deepEqual(a.log,d.log)
  b.connected=false
  room.run(6)
  assert.ok(!a.log.some(e=>e.tool===72))
})

test('restoring a room without its drivers releases all formerly occupied seats',()=>{
  const room = new Room()
  room.state.bw = checkpoint(5,300,[[1,'b',...encodeRay(action(7))],[5,'c',...encodeRay(action(71))]])
  const a = room.join('a')
  room.run(8)
  assert.deepEqual(a.log.map(({tick,id,tool})=>[tick,id,tool]),[
    [1,'b',7],[5,'c',71],[301,'b',72],[301,'c',72],
  ])
})

test('compact checkpoint preserves quantized rays and rejects truncated or malformed saves',()=>{
  const events = Array.from({length:10500},(_,i)=>[i+1,'pilot '+(i%4),...encodeRay({
    ...action(i%7),eye:[EAST-.25,19,DEPTH-.5],dir:[-.6,.8,0]})])
  const state = checkpoint(5,10500,events)
  assert.ok(Buffer.byteLength(JSON.stringify(state)) < 256*1024)
  assert.deepEqual(restore(state).events,events)
  assert.equal(checkpoint(5,10501,[...events,events.at(-1)]),null)
  assert.equal(restore({...state,log:state.log.slice(1)}),null)
  assert.equal(restore({...state,tick:1}),null)
})

test('checkpoint preserves all 17 bits of X independently of Y',()=>{
  const events = [65535/384,65536/384,WIDTH].map((x,i)=>[i+1,'b',...encodeRay({
    tool:7,eye:[x,i*12,QUAY],dir:[0,-.6,-.8],
  })])
  const state = checkpoint(5,3,events)
  assert.equal(state.format,7)
  assert.equal(state.map,'mill')
  assert.deepEqual(restore({...state,format:5}),restore(state))
  assert.equal(atob(state.log).length,3*18)
  assert.deepEqual(restore(state).events,events)
  assert.equal(restore({...state,format:2}),null)
  // Corrupt a valid save by moving its last ray one unit past the quay.
  const bytes = Buffer.from(state.log,'base64')
  bytes.writeUInt16BE(QUAY*384+1,2*18+10)
  assert.equal(restore({...state,log:bytes.toString('base64')}),null)
})

test('legacy checkpoints move the city and shipyard east exactly once',()=>{
  for (const [format,edge] of [[2,EAST],[3,WIDTH]]) {
    const events = [[1,'b',...encodeRay(action(3,edge-WEST))]]
    const old = {...checkpoint(5,1,events),format}
    const moved = restore(old)
    assert.deepEqual(moved.events,[[1,'b',...encodeRay(action(3,edge))]])
    assert.deepEqual(restore(checkpoint(5,1,moved.events)),moved)
  }
})

test('a guest bores through rock below street level and the late arrival sees the same wall',()=>{
  const room=new Room()
  function join(id) {
    const world=new World(512,96)
    world.earth=new Earth(world)
    world.box(408,-36,25,24,24,23,M.Air)
    world.track()
    const peer=room.join(id,{
      reset(){world.restore();world.seed=7463},
      step(dt,actions){
        for(const a of actions) {
          const hit=world.ray(a.eye,a.dir,2.65)
          assert.ok(hit && hit.point[1]<0)
          assert.ok(world.hit(hit,a.tool)>0)
        }
      },
    })
    Object.assign(peer.pose,{x:52.5,y:-4.5,z:5,tool:2})
    peer.field=world.earth
    return peer
  }
  const host=join('a'),guest=join('b')
  room.run(6)
  const drill={eye:[52.5,-2.875,5],dir:[0,0,1],tool:2}
  const bad=encodeRay(drill)
  bad[2]=null
  assert.ok(!validRay(bad))
  assert.ok(guest.coop.submit(drill))
  room.run(14)
  assert.equal(host.coop.peers.get('b').y,-4.5)
  assert.equal(host.log.length,1)
  assert.equal(host.field.get(420,-23,48),M.Air)
  assert.deepEqual(guest.field.tiles,host.field.tiles)
  const late=join('c')
  room.run(8)
  room.catchUp(host,late)
  assert.deepEqual(late.field.tiles,host.field.tiles)
})

test('doors use shared E actions and preserve broken glazing on a late join and reclose',()=>{
  const room=new Room()
  function join(id) {
    const world=new World(512,64)
    frame(world,[]).door(408,0,24,16,19,'glass')
    const doors=new Doors(world)
    const game={world,doors,coop:true,replaying:true}
    world.track()
    const peer=room.join(id,{
      reset(){world.restore();doors.reset();world.seed=7463},
      step(dt,actions){
        for(const a of actions) {
          if(a.tool===5) {
            const door=doors.nearby(a)
            assert.ok(door)
            assert.ok(doors.use(game,door,a.eye))
          } else {
            const hit=world.ray(a.eye,a.dir,2.4)
            assert.ok(hit && world.hit(hit,a.tool)>0)
          }
        }
        doors.step(game,dt)
      },
    })
    peer.world=world
    return peer
  }
  const host=join('a'),guest=join('b')
  room.run(6)
  const ray={eye:[411.5/8,12.5/8,4.5],dir:[0,0,-1]}
  assert.equal(host.world.get(411,12,24),M.Glass)
  assert.ok(guest.coop.submit({...ray,tool:1}))
  room.run(6)
  assert.equal(host.world.get(411,12,24),0)
  assert.ok(guest.coop.submit({...ray,tool:5}))
  room.run(18)
  assert.equal(host.world.get(416,9,24),0)
  const late=join('c')
  room.run(8)
  room.catchUp(host,late)
  assert.deepEqual(late.world.data,host.world.data)
  assert.ok(late.coop.submit({...ray,tool:5}))
  room.run(22)
  assert.ok(host.world.get(416,9,24))
  assert.equal(host.world.get(411,12,24),0)
  assert.deepEqual(guest.world.data,host.world.data)
  assert.deepEqual(late.world.data,host.world.data)
})
