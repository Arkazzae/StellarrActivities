import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../src/bay.js'
import { DT } from '../src/sea.js'
import { roles } from '../src/species.js'
import { Atlas,CHUNK,biomes } from '../src/atlas.js'
import { background,tally } from '../src/ecosystem.js'
import { profile } from '../src/families.js'
import { almanac,track } from '../src/almanac.js'
import { NATURAL,near,watch } from '../src/tides.js'
import { REEF,foods,mutations,sizes,standard,valid } from '../src/worlds.js'
import { expanse,packDesign } from '../src/reef.js'
import { bodies,charter,enroll,farFrame,learn,nearFrame,pack,readFar,readNear,shell,unpack,validCharter } from '../src/wide.js'
import { Channel } from '../src/coop.js'

const rules=(more={})=>({size:160,evolving:true,mutation:'normal',food:'normal',seed:7,...more})
const json=value=>JSON.parse(JSON.stringify(value))
const pass=(w,seconds)=>{for(let i=0;i<seconds/DT;i++) background(w)}
const eye=(x,y,zoom,more={})=>({x,y,wide:640/zoom,high:410/zoom,half:Math.hypot(640,410)/zoom,zoom,pick:0,lit:0,...more})
const old=expanse(rules({mutation:'often'}))
pass(old,1500)

test('only known settings reach the engine',()=>{
  assert(valid(standard()))
  assert(valid(rules()))
  for(const bad of [null,{},rules({size:5000}),rules({evolving:1}),rules({mutation:'toString'}),rules({food:'__proto__'}),
    rules({seed:-1}),rules({seed:2**32}),rules({seed:.5})]) assert(!valid(bad),JSON.stringify(bad))
  assert.equal(Object.values(sizes).filter(n=>n!==REEF).every(n=>n%CHUNK===0),true)
  assert(Object.values(mutations).flat().every(n=>n>0 && n<1) && Object.values(foods).every(n=>n>0))
})

test('maps of every size hold all five waters and a free start',()=>{
  for(const size of [sizes.bayMap,sizes.seaMap,sizes.oceanMap]) for(let seed=0;seed<8;seed++) {
    const a=new Atlas(seed,size),found=new Set()
    for(let y=-size;y<size;y+=CHUNK) for(let x=-size;x<size;x+=CHUNK) if(Math.hypot(x,y)<size-5) found.add(a.biome(x+4,y+4))
    assert.equal(found.size,biomes.length,size+' '+seed)
    assert(!a.solid(0,0,8))
  }
})

test('an evolving ocean starts with single cells and grows a family tree',()=>{
  const w=expanse(rules({mutation:'often'}))
  assert.equal(w.clans.size,3)
  assert(w.sleepers.every(o=>o.design.genome.length===1))
  const before=almanac(w)
  assert.equal(before.record,1)
  const now=almanac(old),size=now.rows.at(-1)[4]/10
  assert(size>before.rows[0][4]/10+3,'mean size '+size)
  assert(now.record>=3)
  assert(now.families>10,now.families+' families')
  assert(now.news.some(n=>n.kind==='split') && now.births>500 && now.deaths>500)
  const n=tally(old)
  for(const role of roles) assert(n[role]>15,role+' '+n[role])
  // Every family that still lives can name its ancestors.
  for(const c of old.clans.values()) assert(!c.parent || old.clans.has(c.parent))
  assert(now.rows.length<=240)
})

test('a settled ocean keeps its species',()=>{
  const w=expanse(rules({evolving:false}))
  assert(w.sleepers.some(o=>o.design.genome.length>1))
  pass(w,120)
  assert(tally(w).all>200)
})

test('whoever follows a creature moves on to its youngest child',()=>{
  const w=expanse(rules()),memo={}
  let mother
  for(let i=0;i<9000 && !mother;i++) {
    background(w)
    mother=w.sleepers.find(o=>o.kids>1 && w.sleepers.filter(c=>c.by===o.id).length>1)
  }
  memo.id=mother.id
  const card=track(w,memo)
  assert.equal(card.kids,mother.kids)
  assert(!card.heir)
  const young=w.sleepers.filter(o=>o.by===mother.id).sort((a,b)=>b.born-a.born)[0]
  const last=w.sleepers.pop()
  if(last!==mother) {w.sleepers[mother.n]=last;last.n=mother.n}
  w.life[mother.i].splice(w.life[mother.i].indexOf(mother),1)
  const next=track(w,memo)
  assert(next.heir)
  assert.equal(next.id,young.id)
  assert.equal(memo.id,young.id)
  assert.equal(track({...w,sleepers:[],animals:[]},memo),null)
})

test('slow time runs the physics in view, fast time only records',()=>{
  const w=expanse(rules()),close=near(eye(0,0,20))
  assert.equal(near(eye(0,0,3)).length,0)
  watch(w,60,close,1,1e9)
  assert.equal(w.tick,60)
  assert(w.animals.length>0 && w.awake.size>0)
  const all=tally(w).all
  assert.equal(watch(w,64.5,close,NATURAL*4,1e9),.5)
  assert.equal(w.tick,124)
  assert.equal(w.animals.length,0)
  assert(Math.abs(tally(w).all-all)<all*.1)
  assert.equal(w.time,w.tick*DT)
})

// A guest of `w` who has seen nothing yet.
function guest(w) {
  const g=shell(charter(w))
  enroll(g,json(charter(w)))
  return g
}
const ask=(w,g)=>{const n=g.wanted.size;learn(g,json(bodies(w,[...g.wanted])));return n}

test('a guest sees the water in front of the camera, creature by creature',()=>{
  const w=expanse(rules())
  pass(w,200)
  const cam=eye(0,0,18)
  watch(w,90,near(cam),1,1e9)
  const g=guest(w)
  let bytes=nearFrame(w,1,cam)
  assert(bytes.length<30000,bytes.length+' bytes')
  assert(readNear(g,bytes))
  assert(!readNear(g,bytes),'a frame counts once')
  assert(ask(w,g)>0)
  assert(readNear(g,nearFrame(w,2,cam)))
  assert.equal(g.wanted.size,0)
  const seen=w.animals.filter(o=>Math.abs(o.x)<cam.wide+5 && Math.abs(o.y)<cam.high+5)
  assert.equal(g.animals.length,seen.length)
  for(const [i,o] of seen.entries()) {
    const q=g.animals[i]
    assert.equal(q.id,o.id)
    assert(Math.hypot(q.x-o.x,q.y-o.y)<.01)
    assert.equal(q.design.role,o.design.role)
    assert.deepEqual(profile(q.design).tissue,profile(o.design).tissue)
    assert.equal(q.body.active.length,o.body.active.length)
    assert(Math.abs(q.energy-o.energy)<1)
  }
  assert.equal(g.tick,w.tick)
  assert.equal(g.tide,w.tide)
  assert(!readNear(g,bytes.slice(0,40)) && !readNear(g,new Uint8Array(3)))
})

test('from far away a guest gets dots first and bodies after coming closer',()=>{
  const g=guest(old),whole=eye(0,0,2),lit=almanac(old).clans[0].id
  const dots=farFrame(old,1,{...whole,lit},false)
  assert(dots.length<64*1024)
  assert(readFar(g,dots,1))
  const all=tally(old)
  assert.equal(g.sleepers.length,all.all)
  assert.equal(g.sleepers.filter(o=>o.design.clan===lit).length,old.clans.get(lit).count)
  for(const role of roles) assert.equal(g.sleepers.filter(o=>o.design.role===role).length,all[role])
  const cam=eye(0,0,5)
  assert(readFar(g,farFrame(old,2,cam,true),2))
  for(let n=3;g.wanted.size && n<20;n++) {ask(old,g);readFar(g,farFrame(old,n,cam,true),n)}
  assert(g.sleepers.length>10 && g.sleepers.every(o=>o.design.genome.length))
  assert(!readFar(g,dots,30),'older frames stay out')
})

test('the next host gets the same creatures, families and clock',async()=>{
  const text=await pack(old),w=await unpack({rules:old.choice},text)
  assert.deepEqual(tally(w),tally(old))
  const mine=new Map(w.sleepers.map(o=>[o.id,o]))
  for(const o of old.sleepers) {
    const q=mine.get(o.id)
    assert(Math.hypot(q.x-o.x,q.y-o.y)<.05)
    assert.deepEqual(profile(q.design).tissue,profile(o.design).tissue)
    assert.equal(q.gen,o.gen)
    assert.equal(w.clans.get(q.design.clan).name,old.clans.get(o.design.clan).name)
  }
  assert.equal(w.beat,old.beat)
  assert.deepEqual(w.log,old.log)
  assert(w.serial>=Math.max(...w.sleepers.map(o=>o.id)))
  pass(w,60)
  assert(tally(w).all>.7*tally(old).all)
  await assert.rejects(unpack({rules:old.choice},text.slice(0,400)))
  await assert.rejects(unpack({rules:old.choice},'nonsense'))
})

test('the largest ocean fits into the state of a channel',async()=>{
  const w=expanse(rules({size:640,mutation:'often',food:'rich'}))
  pass(w,240)
  const text=await pack(w)
  const full={reef:charter(w),life:{rules:w.choice,data:text}}
  assert(Buffer.byteLength(JSON.stringify(full))<200*1024,JSON.stringify(full).length+' bytes')
  // An ocean over the limit thins out instead of failing to save.
  const thin=await unpack({rules:w.choice},await pack(w,20000))
  const n=tally(thin),before=tally(w)
  assert(n.all<before.all && roles.every(role=>n[role]>0))
})

test('a forged charter stays out',()=>{
  const w=expanse(rules()),good=json(charter(w))
  assert(validCharter(good))
  for(const bad of [{rules:{}},{epoch:-1},{pvp:1},{crew:null},{crew:[['a']]},{layout:1.5}]) assert(!validCharter({...good,...bad}),JSON.stringify(bad))
})

// Two or more members on one table: messages arrive at once, state is JSON.
function table(ids) {
  let leader=ids[0],now=5000,state={}
  const rooms=new Map(),handlers=new Map(ids.map(id=>[id,new Map()])),watchers=[]
  const online=new Set(ids),heaviest={}
  const open=id=>{
    const room=new Channel({
      context:{me:{id},sessionId:'table'},now:()=>now,host:{get:()=>leader,transfer:async()=>{}},
      state:{get:()=>state,subscribe:f=>{watchers.push([id,f]);return ()=>{}},set:async change=>{
        assert.equal(id,leader,'only the host writes')
        state=json({...state,...change})
        assert(JSON.stringify(state).length<256*1024)
        for(const [who,f] of watchers) if(online.has(who)) f(state)
      }},
      participants:{get:()=>[...online].map(id=>({id,connected:true}))},
      connection:{get:()=>'connected'},
      on:(kind,f)=>{handlers.get(id).set(kind,f);return ()=>{}},
      send:(kind,data,{to}={})=>{
        const body=data instanceof Uint8Array ? data.slice() : json(data)
        const size=data instanceof Uint8Array ? data.length : JSON.stringify(data).length
        heaviest[kind]=Math.max(heaviest[kind]??0,size)
        assert(size<64*1024,kind+' '+size)
        for(const who of to ? [to] : online) if(who!==id && online.has(who)) handlers.get(who).get(kind)?.(body,{from:id})
        return true
      },
    })
    rooms.set(id,room)
    return room
  }
  return {open,rooms,heaviest,get state() {return state},
    drop(id,next) {online.delete(id);rooms.delete(id);leader=next},
    async run(seconds,input={}) {
      for(let t=0;t<seconds;t+=1/20) {
        now+=50
        for(const [id,room] of rooms) room.update(.05,input[id]??null)
        // Saving an ocean takes a few turns of the event loop.
        await new Promise(setImmediate)
      }
    }}
}

test('the host opens a larger map, guests watch, swim and inherit it',async()=>{
  const at=table(['a','b','c']),a=at.open('a'),b=at.open('b'),c=at.open('c')
  a.request('join',library[0])
  await at.run(.5)
  assert(!b.renew(rules()),'guests do not pick maps')
  assert(!a.renew({size:9}))
  assert(a.renew(rules()))
  await at.run(1)
  assert(b.wide && c.wide)
  assert(a.player && b.world.roster.has('a'),'swimmers come along')
  a.request('leave')
  await at.run(1)

  // Nobody swims: the host sets the speed, everyone watches the same.
  const views=[a,b,c].map(room=>room.sight())
  b.pace({speed:64})
  assert.equal(b.speed,1)
  a.pace({speed:64})
  a.pace({speed:63})
  assert.equal(a.speed,64)
  for(const v of views) v.advance(.05,eye(0,0,2))
  await at.run(12)
  assert(a.world.tide>300,'tide '+a.world.tide)
  assert.equal(b.speed,64)
  assert(Math.abs(b.world.tide-a.world.tide)<200)
  const crowd=tally(a.world).all
  assert(Math.abs(b.world.sleepers.length-crowd)<.1*crowd)
  assert.equal(views[1].counts().all>0,true)
  a.pace({speed:1})
  const pick=a.world.sleepers[0].id
  for(const v of views) v.advance(.05,eye(a.world.sleepers[0].x,a.world.sleepers[0].y,18,{pick}))
  views[1].reading=true
  await at.run(3)
  assert.equal(views[1].card().id,views[0].card() && b.card.id)
  assert(views[1].card().design.genome.length)
  assert(views[1].page().clans.length>0)
  assert.equal(views[1].company().length,2)
  assert(b.world.animals.length>0,'live bodies close to the camera')

  // One of them jumps in. Time is real again for all.
  a.pace({speed:256})
  b.request('join',library[2])
  await at.run(1,{b:{angle:0,push:1}})
  assert(b.player && a.world.roster.has('b'))
  assert.equal(views[0].speed,1)
  assert.equal(views[2].speed,1)
  assert(!views[0].leads)
  const start=b.player.x
  await at.run(2,{b:{angle:0,push:1}})
  assert(b.player.x>start+1,'swims')
  assert(!b.waiting)

  // The host leaves. Another member carries the ocean on.
  await at.run(14,{b:{angle:0,push:.2}})
  await new Promise(done=>setTimeout(done,50))
  assert(at.state.life)
  const n=tally(a.world).all,tide=a.world.tide,x=b.player.x,id=b.player.id
  at.drop('a','b')
  for(let i=0;i<60 && !(b.host && b.ready);i++) {await at.run(.05,{b:{push:0}});await new Promise(done=>setTimeout(done,5))}
  assert(b.ready && b.host)
  await at.run(1,{b:{push:0}})
  assert.equal(b.player.id,id)
  assert(Math.abs(b.player.x-x)<3)
  assert(Math.abs(tally(b.world).all-n)<.2*n)
  assert(b.world.tide>=tide-80 && c.world.tide>=b.world.tide-10)
  assert(!c.waiting)
  assert(b.renew({...rules(),size:REEF}))
  await at.run(.5)
  assert(!c.wide && !b.wide && b.player)
  assert.equal(at.state.life,null)
  for(const room of [b,c]) room.close()
})
