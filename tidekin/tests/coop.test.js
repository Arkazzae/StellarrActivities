import test from 'node:test'
import assert from 'node:assert/strict'
import { library,dna } from '../src/bay.js'
import { DT,spawn } from '../src/sea.js'
import { newCell,stream } from '../src/species.js'
import { attach,cost,grow } from '../src/points.js'
import { FULL,eggOf } from '../src/egg.js'
import { reef,join,leave,evolve,settleEgg,perspective,packDesign,unpackDesign,swimTogether } from '../src/reef.js'
import { checkpoint,frame,readFrame,restore } from '../src/packets.js'
import { Channel } from '../src/coop.js'

function team() {
  const w=reef(38423)
  w.animals=[]
  w.food=[]
  w.suns=[]
  join(w,'a',library[0])
  join(w,'b',library[2])
  return w
}
function duel() {
  const w=team(),a=w.roster.get('a'),b=w.roster.get('b')
  a.x=3;b.x=b.y=0
  a.protectedUntil=b.protectedUntil=0
  return {w,a,b}
}
const controls=(a={},b={})=>new Map([['a',a],['b',b]])
function brood(w,id) {
  assert(settleEgg(w,id,w.roster.get(id).id))
  eggOf(perspective(w,id)).turn=FULL
}
const json=value=>JSON.parse(JSON.stringify(value))

test('one pellet can be collected once and helps a nearby ally',()=>{
  const w=team(),a=w.roster.get('a'),b=w.roster.get('b')
  w.food.push({x:0,y:0})
  swimTogether(w,controls())
  assert.equal(w.food.length,0)
  assert.equal(a.meals,1)
  assert.equal(b.meals,0)
  assert.equal(b.helped,w.time)
  assert(b.energy>84)
  assert.equal(perspective(w,'a').player,a)
  assert.equal(perspective(w,'b').player,b)
  assert(!join(w,'b',library[0]))
  assert(!perspective(w,'unknown'))
})

test('teammates cannot bite each other but can strike prey together',()=>{
  const {w,a,b}=duel()
  assert.equal(w.pvp,false)
  for(let i=0;i<42;i++) swimTogether(w,controls())
  assert.equal(a.damage,0)
  assert.equal(b.hits,0)
  a.x=-4
  const prey=spawn(w,library[0],3,0)
  prey.script=()=>({})
  for(let i=0;i<8;i++) swimTogether(w,controls())
  assert.equal(b.hits,1)
  assert(prey.damage>0)
  assert(a.helped>0)
})

test('a PvP bite costs the victim energy, awards DNA and drops the attacker’s shield',()=>{
  const {w,a,b}=duel()
  w.pvp=true
  b.protectedUntil=12
  for(let i=0;i<8;i++) swimTogether(w,controls())
  assert(a.damage>0 && a.energy<83)
  assert.equal(b.hits,1)
  assert.equal(dna(b),3)
  assert.equal(a.hits,0)
  assert.equal(a.helped,undefined)
  assert(a.protectedUntil>w.time)
  assert.equal(b.protectedUntil,0)
  w.food.push({x:a.x,y:a.y})
  swimTogether(w,controls())
  assert.equal(b.helped,w.time)
})

test('PvP respects shelter, join protection and both edges of a rules change',()=>{
  for(const scenario of ['sheltered','protected','off','on']) {
    const {w,a,b}=duel()
    w.pvp=scenario!=='on'
    if(scenario==='protected') a.protectedUntil=12
    for(let i=0;i<8;i++) {
      if(i===2 && ['on','off'].includes(scenario)) w.pvp=!w.pvp
      const inputs=controls()
      if(scenario==='sheltered') inputs.delete('a')
      swimTogether(w,inputs)
      if(i<5) assert.equal(a.damage,0,scenario)
    }
    // A jaw already touching someone starts over once PvP is on.
    assert.equal(b.hits,Number(scenario==='on'),scenario)
    assert.equal(a.damage>0,scenario==='on',scenario)
  }
})

test('an in-flight PvP attack survives host migration and can trigger a protected respawn',()=>{
  const {w,a}=duel()
  w.pvp=true
  a.energy=5
  swimTogether(w,controls())
  const save=json(checkpoint(w))
  const copy=restore(save)
  assert.equal(copy.pvp,true)
  assert(copy.roster.get('b').strike.pvp)
  for(let i=0;i<7;i++) swimTogether(copy,controls())
  const fresh=copy.roster.get('a')
  assert.equal(copy.roster.get('b').hits,1)
  assert(fresh.respawned && fresh.id!==a.id && fresh.protectedUntil>copy.time)
  assert(!restore({...save,pvp:'false'}))
  delete save.pvp
  assert.equal(restore(save).pvp,false)
})

test('editing shelters only the editor, evolution is personal, colonies are shared',()=>{
  const w=team(),a=w.roster.get('a'),b=w.roster.get('b')
  const single=new Map([['b',{angle:0,push:1}]])
  w.food.push({x:0,y:0})
  for(let i=0;i<10;i++) swimTogether(w,single)
  assert.equal(a.energy,83)
  assert.equal(a.meals,0)
  assert(b.x>1)
  assert(!evolve(w,'a',a.id,a.design))
  a.meals=8
  assert(!evolve(w,'a',a.id,a.design),'no egg yet')
  assert(!settleEgg(w,'b',b.id))
  assert(!settleEgg(w,'a',b.id))
  brood(w,'a')
  assert(settleEgg(w,'a',a.id),'a repeated request is not an error')
  assert.equal(w.eggs.length,1)
  assert(!evolve(w,'b',a.id,a.design))
  assert(!evolve(w,'a',a.id,{...a.design,genome:[...a.design.genome,newCell(0),newCell(1)]}))
  // The host charges every body, whatever the client claims to own.
  assert(!evolve(w,'a',a.id,library[1]))
  const upgrade={...a.design,genome:[grow(a.design.genome[0],2,1)]}
  upgrade.genome=attach(upgrade.genome,2,0,Math.PI)
  assert.equal(cost(a.design,upgrade),8)
  assert(evolve(w,'a',a.id,upgrade))
  assert(!evolve(w,'a',a.id,upgrade))
  const child=w.roster.get('a')
  assert.equal(child.generation,2)
  assert.equal(perspective(w,'a').goal,12)
  child.sun=12
  brood(w,'a')
  assert(evolve(w,'a',child.id,library[0]))
  const third=w.roster.get('a')
  assert.equal(dna(third),0,'selling parts cannot pay for a colony')
  third.sun=16
  swimTogether(w,controls())
  assert.equal(w.colonies,1)
  assert.equal(perspective(w,'b').colonies,1)
  assert.equal(w.roster.get('b'),b)
  assert.equal(dna(third),0)
  assert.equal(third.generation,1)
  assert.equal(w.animals.length,2)
  third.energy=0
  swimTogether(w,controls())
  assert.equal(w.roster.get('a').design,third.design)
  assert(w.roster.get('a').respawned)
  assert.equal(w.roster.get('b'),b)
  assert(leave(w,'a'))
  assert(!leave(w,'a'))
  assert.deepEqual(w.animals,[b])
})

test('only a viable selected genome crosses the room boundary',()=>{
  const d={...library[0],id:'custom-123',name:'Żółwik',secret:123}
  const packet=packDesign(d)
  const incoming=unpackDesign(json(packet))
  assert.equal(incoming.name,d.name)
  assert.deepEqual(incoming.genome,d.genome)
  assert(!incoming.brain && !incoming.secret)
  for(const payload of [null,{},[],[0,0,0,[]],[0,0,0,Array(9).fill(packet[3][0])],
    ['x'.repeat(30),0,0,packet[3]],['bad',4,0,packet[3]]]) assert(!unpackDesign(payload))
  packet[3][0][3]=999
  assert(!unpackDesign(packet))
})

test('a late join and a promoted host restore the same reef, cells and in-flight bites',()=>{
  const w=reef(4899)
  join(w,'a',library[0]);join(w,'b',library[2])
  const b=w.roster.get('b')
  b.body.parts[1].hp=.7
  const prey=spawn(w,library[0],b.x+3,b.y)
  prey.slot=0
  w.animals=w.animals.filter(o=>o===prey || o.slot!==0)
  w.roster.get('a').meals=8
  assert(settleEgg(w,'a',w.roster.get('a').id))
  eggOf(perspective(w,'a')).turn=-7.25
  b.angle=0
  swimTogether(w,controls({push:1}))
  const copy=restore(json(checkpoint(w)))
  assert.deepEqual(frame(copy),json(frame(w)))
  assert(copy.roster.get('b').strike)
  assert.equal(copy.roster.get('b').body.parts[1].hp,.7)
  assert(Math.abs(eggOf(perspective(copy,'a')).turn+7.25)<.1)
  assert.equal(copy.roster.get('a').body.radius,w.roster.get('a').body.radius)
  const old=frame(w)
  for(let i=0;i<100;i++) swimTogether(w,controls({push:.5,angle:i/30}))
  const update=json(frame(w))
  assert(readFrame(copy,update))
  assert(!readFrame(copy,old))
  assert(!readFrame(copy,{...update,tick:110,animals:[...update.animals,update.animals[0]]}))
  assert(!readFrame(copy,{...update,tick:110,layout:w.layout+1}))
  assert(!readFrame(copy,{...update,tick:110,eggs:[[prey.id,0,0,0,3]]}),'only players lay eggs')
  assert.deepEqual(frame(copy),update)
  swimTogether(copy,controls())
  assert.equal(copy.tick,w.tick+1)
  assert.equal(copy.roster.size,2)
})

test('128 participants with eight-cell designs fit the SDK frame and checkpoint limits',()=>{
  const w=reef(12),rand=stream(87)
  const d={...library[0],id:'custom-long',name:'Ż'.repeat(26),
    genome:[library[0].genome[0],...Array.from({length:7},(_,i)=>newCell(i,rand()*6))]}
  const all=new Map()
  for(let i=0;i<128;i++) {
    const id=String(i).padStart(64,'x')
    assert(join(w,id,d))
    all.set(id,{angle:rand()*6,push:.5})
  }
  for(const o of w.roster.values()) {o.meals=8;settleEgg(w,o.owner,o.id)}
  for(let i=0;i<30;i++) swimTogether(w,all)
  const save=json(checkpoint(w))
  assert(Buffer.byteLength(JSON.stringify({reef:save}))<256*1024)
  assert(Buffer.byteLength(JSON.stringify(save.frame))<64*1024)
  assert.equal(restore(save).roster.size,128)
})

test('only the connected SDK host changes PvP, even on an empty reef at tick zero',()=>{
  let leader='a',connected=true,saved
  function channel(id) {
    return new Channel({
      context:{me:{id},sessionId:'test'},now:()=>2000,host:{get:()=>leader},
      state:{get:()=>({reef:saved}),subscribe:()=>()=>{},set:async s=>{saved=s.reef}},
      participants:{get:()=>['a','b'].map(id=>({id,connected:true}))},
      connection:{get:()=>connected?'connected':'reconnecting'},on:()=>()=>{},send:()=>true,
    })
  }
  const host=channel('a'),guest=channel('b')
  host.accept('b',{boot:1,seq:1,actor:0,input:null,op:{kind:'pvp',seq:1,body:true}})
  assert.equal(host.world.pvp,false)
  assert(!host.setPvp('true'))
  assert(host.setPvp(true))
  assert(!host.setPvp(true))
  const previous=saved
  guest.load(saved)
  assert(guest.world.pvp)
  assert(!guest.setPvp(false))
  leader='b'
  assert(!host.setPvp(false))
  assert(!guest.setPvp(false))
  guest.elect()
  connected=false
  assert(!guest.setPvp(false))
  connected=true
  assert(guest.setPvp(false))
  assert.equal(saved.frame.tick,previous.frame.tick)
  assert(saved.frame.layout>previous.frame.layout)
  host.elect()
  host.load(previous)
  assert.equal(host.world.pvp,false)
  host.close();guest.close()
})

test('the host uses SDK identity, rejects stale input and consumes each button once',()=>{
  let now=2000
  const room=new Channel({
    context:{me:{id:'a'},sessionId:'test'},now:()=>now,host:{get:()=>'a'},
    state:{get:()=>({}),subscribe:()=>()=>{},set:async()=>1},
    participants:{get:()=>['a','b'].map(id=>({id,connected:true}))},
    connection:{get:()=>'connected'},on:()=>()=>{},send:()=>true,
  })
  const m={boot:1,seq:1,actor:0,op:{seq:1,kind:'join',body:packDesign(library[2]),owner:'a'},input:null}
  room.accept('outsider',m)
  room.accept('b',m)
  room.accept('b',{...m,seq:2})
  assert.equal(room.world.roster.size,1)
  const actor=room.world.roster.get('b').id
  const press={boot:1,seq:3,actor,input:[0,1,false,1]}
  room.accept('b',press)
  room.accept('b',{...press,seq:2,input:null})
  assert.deepEqual(room.controls(now).get('b'),{angle:0,push:1,brake:false,dash:true})
  room.accept('b',{...press,seq:4})
  assert(!room.controls(now).get('b').dash)
  now+=2000
  room.update(DT,null)
  assert(room.world.roster.get('b').sheltered)
  room.close()
})
