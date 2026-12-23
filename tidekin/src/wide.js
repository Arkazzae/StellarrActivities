import { DT,ACTIONS,grow,rebuild,spawn } from './sea.js'
import { flex } from './softbody.js'
import { cell,TAU,TYPES } from './body.js'
import { issue,roles,stream,validGenome } from './species.js'
import { CHUNK } from './atlas.js'
import { BITES,SHELL } from './egg.js'
import { at,place,settle } from './ecosystem.js'
import { hue,survey } from './families.js'
import { expanse,packDesign,unpackDesign } from './reef.js'
import { valid } from './worlds.js'

// How a large map travels through a voice channel. It holds thousands of
// creatures, so nobody ever gets all of it: every member receives the water
// in front of their own eyes. Bodies are looked up once and then only named
// by a number. The whole ocean is stored for the next host.
const effects=['eat','hit','dash','death']
const whole=n=>Number.isSafeInteger(n) && n>=0
const clip=(n,lo,hi)=>n<lo ? lo : n>hi ? hi : n

class Writer {
  constructor(size=4096) {this.view=new DataView(new ArrayBuffer(size));this.n=0}
  room(k) {
    if(this.n+k<=this.view.byteLength) return
    const next=new Uint8Array(Math.max(2*this.view.byteLength,this.n+k))
    next.set(new Uint8Array(this.view.buffer,0,this.n))
    this.view=new DataView(next.buffer)
  }
  u8(v) {this.room(1);this.view.setUint8(this.n,clip(Math.round(v),0,255));this.n++}
  u16(v) {this.room(2);this.view.setUint16(this.n,clip(Math.round(v),0,65535));this.n+=2}
  i16(v) {this.room(2);this.view.setInt16(this.n,clip(Math.round(v),-32768,32767));this.n+=2}
  u32(v) {this.room(4);this.view.setUint32(this.n,v);this.n+=4}
  f32(v) {this.room(4);this.view.setFloat32(this.n,v);this.n+=4}
  // Small numbers take one byte.
  var(v) {
    v=Math.max(0,Math.round(v))
    while(v>127) {this.room(1);this.view.setUint8(this.n++,v%128+128);v=Math.floor(v/128)}
    this.u8(v)
  }
  text(s) {const b=new TextEncoder().encode(s);this.var(b.length);for(const x of b) this.u8(x)}
  get bytes() {return new Uint8Array(this.view.buffer,0,this.n)}
}
class Reader {
  constructor(bytes) {this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);this.n=0}
  u8() {return this.view.getUint8(this.n++)}
  u16() {this.n+=2;return this.view.getUint16(this.n-2)}
  i16() {this.n+=2;return this.view.getInt16(this.n-2)}
  u32() {this.n+=4;return this.view.getUint32(this.n-4)}
  f32() {
    this.n+=4
    const v=this.view.getFloat32(this.n-4)
    if(!Number.isFinite(v)) throw Error('Bad number')
    return v
  }
  var() {
    let v=0
    for(let k=1;k<2**42;k*=128) {const b=this.u8();v+=(b&127)*k;if(b<128) return v}
    throw Error('Bad number')
  }
  text() {const n=this.var();this.n+=n;return new TextDecoder().decode(new Uint8Array(this.view.buffer,this.view.byteOffset+this.n-n,n))}
}

// --- bodies by number ---
export function number(w,design) {
  const book=w.book??={numbers:new WeakMap(),designs:new Map(),next:0}
  let n=book.numbers.get(design)
  if(!n) {
    n=++book.next
    book.numbers.set(design,n)
  }
  book.designs.set(n,design)
  // Forget bodies nobody has any more. A late question about one is not
  // answered, and by then its last owner has left the picture as well.
  if(book.designs.size>6000) for(const [k,d] of book.designs) if(k<n-600 && !w.common.has(d)) book.designs.delete(k)
  return n
}
export function bodies(w,wanted) {
  const list=[]
  for(const n of wanted.slice(0,140)) {
    const d=w.book?.designs.get(n)
    if(d) list.push([n,d.clan??0,roles.indexOf(d.role),d.genome.map(g=>[g.parent,Math.round(g.r*100),+g.angle.toFixed(3),...g.genes])])
  }
  return list
}
export function learn(w,list) {
  if(!Array.isArray(list)) return
  for(const row of list) {
    if(!Array.isArray(row) || !whole(row[0]) || !whole(row[1])) continue
    const d=unpackDesign([0,row[2],0,row[3]])
    if(!d) continue
    w.designs.set(row[0],{role:d.role,genome:d.genome,clan:row[1]})
    w.wanted.delete(row[0])
  }
}
function known(w,n) {
  const d=w.designs.get(n)
  if(!d && w.wanted.size<400) w.wanted.add(n)
  return d
}

// --- the room: rules, players and their bodies ---
export function charter(w,{speed=1,paused=false}={}) {
  return {version:2,rules:w.choice,epoch:w.epoch,layout:w.layout,tick:w.tick,beat:w.beat,pvp:w.pvp,colonies:w.colonies,speed,paused,
    crew:[...w.roster].map(([owner,o])=>[owner,o.id,packDesign(o.design),o.generation,Math.round(o.x*100),Math.round(o.y*100),
      Math.round(o.energy),o.meals,o.hits,Math.round(o.sun)])}
}
export function validCharter(save) {
  return save?.version===2 && valid(save.rules) && [save.epoch,save.layout,save.tick,save.beat,save.colonies].every(whole) &&
    typeof save.pvp==='boolean' && Array.isArray(save.crew) && save.crew.length<=128 &&
    save.crew.every(row=>Array.isArray(row) && row.length===10 && row[0] && typeof row[0]==='string' &&
      whole(row[1]) && row.slice(3).every(Number.isSafeInteger))
}
export function shell(save) {
  const w=expanse(save.rules,{empty:true})
  return Object.assign(w,{designs:new Map(),wanted:new Set(),epoch:save.epoch,layout:0})
}
export function enroll(w,save) {
  const old=w.roster
  w.roster=new Map()
  for(const [owner,id,body,generation,x,y,energy,meals,hits,sun] of save.crew) {
    let o=old.get(owner)
    if(o?.id!==id) {
      const design=unpackDesign(body)
      if(!design) continue
      w.animals=w.animals.filter(a=>a!==o)
      const serial=w.serial
      o=spawn(w,design,x/100,y/100,0,'kin')
      w.serial=Math.max(serial,id)
      Object.assign(o,{id,owner,generation,energy,meals,hits,sun,start:save.tick*DT,protectedUntil:save.tick*DT+3})
      grow(o)
    }
    w.roster.set(owner,o)
  }
  w.animals=w.animals.filter(o=>!o.owner || w.roster.get(o.owner)===o)
  // The news of a birth can overtake the picture of the water around it.
  if(save.tick>w.tick) Object.assign(w,{tick:save.tick,beat:save.beat,time:save.tick*DT,tide:save.beat*DT})
  w.layout=save.layout
  w.pvp=save.pvp
  w.colonies=save.colonies
}

// --- the water around one pair of eyes ---
export function nearFrame(w,seq,eye) {
  const out=new Writer(),{x,y}=eye,wide=Math.min(110,eye.wide+5),high=Math.min(110,eye.high+5),time=w.time
  const inside=p=>Math.abs(p.x-x)<wide && Math.abs(p.y-y)<high
  const spot=p=>{out.i16((p.x-x)*256);out.i16((p.y-y)*256)}
  out.u32(w.epoch);out.u32(seq);out.u32(w.tick);out.u32(w.beat);out.f32(x);out.f32(y)
  const animals=w.animals.filter(inside).slice(0,600)
  out.u16(animals.length)
  for(const o of animals) {
    const hurt=o.body.active.length<o.body.parts.length || o.body.parts.some(p=>p.hp<1)
    const part=o.body.parts.find(p=>p.strike && time-p.strike.at<.7)
    const meal=o.body.active.find(p=>p.snack && time-p.snack.at<.51)
    const jet=time-(o.jetTick??-10)<1,young=time-(o.start??-10)<1.5
    out.u32(o.id)
    out.u32(o.owner ? 0 : number(w,o.design))
    spot(o)
    out.u16(((o.angle%TAU+TAU)%TAU)/TAU*65535)
    out.i16(o.vx*256);out.i16(o.vy*256)
    out.u8(o.energy*2.55)
    out.u8((o.mind.push??0)*200)
    out.u8(o.action)
    out.u8(+hurt|(+!!part)<<1|(+!!meal)<<2|(+!!o.owner)<<3|(+(o.toxin>0))<<4|(+jet)<<5|(+young)<<6)
    if(hurt) {
      out.u8(o.body.parts.length)
      // The upper half of the byte range is a living cell.
      for(const p of o.body.parts) out.u8(p.hp ? 128+127*p.hp : 127*Math.min(1,p.growth))
    }
    if(part) {
      out.u8(part.index);out.i16((part.strike.at-time)*1000);out.i16(part.strike.aim*5000)
      out.u8(part.strike.tissue);out.u8(o.strike?.pvp ? 2 : +!!o.strike)
    }
    if(meal) {
      out.u8(meal.index);out.i16((meal.snack.at-time)*1000);out.i16(meal.snack.dx*1000);out.i16(meal.snack.dy*1000)
      out.i16(meal.snack.aim%TAU*5000);out.u8(meal.snack.dead)
    }
    if(jet) out.i16((o.jetTick-time)*1000)
    if(young) out.i16((o.start-time)*1000)
    if(o.owner) {
      out.u16(o.meals);out.u16(o.hits);out.u8(o.generation);out.u8(+!!o.sheltered|(+!!o.respawned)<<1)
      for(const v of [o.energy,o.sun,o.cooldown,o.recharge,o.stun,o.toxin,o.mealWait,
        Math.max(-1,(o.protectedUntil??0)-time),(o.helped??-10)-time]) out.f32(v)
    }
  }
  const food=w.food.filter(inside).slice(0,1200)
  out.u16(food.length)
  for(const f of food) {spot(f);out.u8(+!!f.dead|(+!!f.rich)<<1|(+(time-(f.at??-10)<.7))<<2)}
  const suns=w.suns.filter(z=>Math.abs(z.x-x)<wide+5 && Math.abs(z.y-y)<high+5).slice(0,60)
  out.u8(suns.length)
  for(const z of suns) {spot(z);out.u8(z.r*50)}
  const eggs=w.eggs.filter(inside).slice(0,60)
  out.u8(eggs.length)
  for(const e of eggs) {out.u32(e.mother);spot(e);out.i16(e.turn*1000);out.u8(e.hp)}
  const events=w.events.filter(inside).slice(-60)
  out.u8(events.length)
  for(const e of events) {spot(e);out.u8(effects.indexOf(e.kind));out.i16((e.at-time)*1000)}
  // How full the sleeping water around it is.
  const {half,span}=w.atlas,far=eye.zoom<9
  const x0=far ? 0 : Math.max(0,Math.floor((x-wide)/CHUNK)+half),x1=far ? -1 : Math.min(span-1,Math.floor((x+wide)/CHUNK)+half)
  const y0=far ? 0 : Math.max(0,Math.floor((y-high)/CHUNK)+half),y1=far ? -1 : Math.min(span-1,Math.floor((y+high)/CHUNK)+half)
  out.u8(x0);out.u8(y0);out.u8(Math.max(0,x1-x0+1));out.u8(Math.max(0,y1-y0+1))
  for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) {
    const n=j*span+i
    out.u8(w.awake.has(n) ? 255 : Math.min(40,w.larder[n]))
  }
  return out.bytes
}
export function readNear(w,bytes) {
  try {
    const r=new Reader(bytes)
    if(r.u32()!==w.epoch) return false
    const seq=r.u32()
    if(seq<=(w.nearSeq??-1)) return false
    const tick=r.u32(),beat=r.u32(),x=r.f32(),y=r.f32(),time=tick*DT
    const spot=()=>({x:x+r.i16()/256,y:y+r.i16()/256})
    const old=new Map(w.animals.map(o=>[o.id,o])),crew=new Map([...w.roster.values()].map(o=>[o.id,o]))
    const bend=Math.floor(tick/7)!==Math.floor(w.tick/7),animals=[]
    for(let n=r.u16();n>0;n--) {
      const id=r.u32(),body=r.u32(),p=spot(),angle=r.u16()/65535*TAU
      const vx=r.i16()/256,vy=r.i16()/256,energy=r.u8()/2.55,push=r.u8()/200,action=r.u8()%ACTIONS.length,flags=r.u8()
      const health=flags&1 ? Array.from({length:r.u8()},()=>r.u8()) : null
      const strike=flags&2 ? [r.u8(),r.i16()/1000+time,r.i16()/5000,r.u8(),r.u8()] : null
      const meal=flags&4 ? [r.u8(),r.i16()/1000+time,r.i16()/1000,r.i16()/1000,r.i16()/5000,r.u8()] : null
      const jet=flags&32 ? r.i16()/1000+time : -10,start=flags&64 ? r.i16()/1000+time : undefined
      const mine=flags&8 ? [r.u16(),r.u16(),r.u8(),r.u8(),...Array.from({length:9},()=>r.f32())] : null
      let o=crew.get(id)
      if(!!mine!==!!o) continue
      if(!o) {
        const design=known(w,body)
        if(!design) continue
        o=old.get(id)
        if(!o || o.design!==design) {
          o=spawn(w,design,p.x,p.y,angle)
          o.id=id
        }
      }
      const known_=old.has(id)
      o.pa=o.angle
      const swing=Math.atan2(Math.sin(angle-o.angle),Math.cos(angle-o.angle))
      Object.assign(o,p,{spin:known_ ? swing*12 : 0,angle:o.angle+swing,vx,vy,speed:Math.hypot(vx,vy),energy,action,
        jetTick:jet,start,toxinTicks:!!(flags&16),strike:null})
      o.mind.push=push
      if(mine) {
        const [meals,hits,generation,bits,exact,sun,cooldown,recharge,stun,toxin,mealWait,shield,helped]=mine
        Object.assign(o,{meals,hits,generation,sheltered:!!(bits&1),respawned:!!(bits&2),energy:exact,sun,cooldown,recharge,stun,toxin,
          mealWait,protectedUntil:time+shield,helped:time+helped})
        grow(o)
      }
      let changed=false
      for(const part of o.body.parts) {
        const v=health ? health[part.index]??255 : 255,hp=v>127 ? Math.max(.01,(v-128)/127) : 0
        if(!!part.hp!==!!hp) changed=true
        part.hp=hp
        part.growth=hp ? 0 : v/127
        part.strike=part.snack=null
      }
      if(changed && o.body.parts.some(p=>p.hp)) rebuild(o)
      const jaw=strike && o.body.parts[strike[0]]
      if(jaw) {
        jaw.strike={at:strike[1],aim:strike[2],tissue:strike[3]%TYPES.length}
        if(strike[4] && jaw.hp && jaw.j) o.strike={part:jaw,aim:strike[2],at:strike[1]+.17,pvp:strike[4]===2}
      }
      const mouth=meal && o.body.parts[meal[0]]
      if(mouth) mouth.snack={at:meal[1],dx:meal[2],dy:meal[3],aim:meal[4],dead:!!meal[5]}
      if(o.body.shape && bend && known_) flex(o,time)
      animals.push(o)
    }
    const food=Array.from({length:r.u16()},()=>{
      const p=spot(),k=r.u8()
      return {...p,dead:!!(k&1),rich:!!(k&2)}
    })
    const suns=Array.from({length:r.u8()},()=>({...spot(),r:r.u8()/50}))
    const eggs=Array.from({length:r.u8()},()=>({mother:r.u32(),...spot(),r:SHELL,turn:r.i16()/1000,hp:Math.min(BITES,r.u8())}))
    const events=Array.from({length:r.u8()},()=>({...spot(),kind:effects[r.u8()%4],at:r.i16()/1000+time}))
    const x0=r.u8(),y0=r.u8(),cols=r.u8(),rows=r.u8(),awake=new Set()
    for(let j=y0;j<y0+rows;j++) for(let i=x0;i<x0+cols;i++) {
      const n=j*w.atlas.span+i,v=r.u8()
      if(v===255) awake.add(n)
      else w.larder[n]=v
    }
    Object.assign(w,{nearSeq:seq,tick,beat,time,tide:beat*DT,animals,food,suns,eggs,events,awake})
    return true
  } catch {return false}
}

// Records: close enough to tell bodies apart, or a cloud of dots.
const stubs=new Map()
function stub(code,lit) {
  const key=code+','+lit
  if(!stubs.has(key)) stubs.set(key,{role:roles[Math.floor(code/24)%3],clan:lit||-1-code%24,genome:[]})
  return stubs.get(key)
}
export function farFrame(w,seq,eye,detail) {
  const out=new Writer(16384),wide=eye.wide+8,high=eye.high+8,list=[]
  const from=w.awake.size && !detail ? [w.sleepers,w.animals] : [w.sleepers]
  for(const group of from) for(const o of group) if(!o.owner && Math.abs(o.x-eye.x)<wide && Math.abs(o.y-eye.y)<high) list.push(o)
  list.sort((a,b)=>a.id-b.id)
  if(detail) list.splice(4000)
  out.u32(w.epoch);out.u32(seq);out.u32(w.tick);out.u32(w.beat);out.u8(+detail);out.u32(eye.lit||0);out.var(list.length)
  let last=0
  for(const o of list) {
    out.var(o.id-last);last=o.id
    out.i16(o.x*32);out.i16(o.y*32)
    if(detail) {out.var(number(w,o.design));out.u8((Math.atan2(o.y-o.oy,o.x-o.ox)/TAU+1)%1*255)}
    else {
      const {role,clan}=o.design
      out.u8(24*roles.indexOf(role)+Math.floor(hue(clan??0)/15)+(eye.lit && clan===eye.lit ? 128 : 0))
    }
  }
  return out.bytes
}
export function readFar(w,bytes,now) {
  try {
    const r=new Reader(bytes)
    if(r.u32()!==w.epoch) return false
    const seq=r.u32()
    if(seq<=(w.farSeq??-1)) return false
    const tick=r.u32(),beat=r.u32(),detail=r.u8(),lit=r.u32(),count=r.var()
    if(count>9000) return false
    w.glide=now
    const old=new Map(w.sleepers.map(o=>[o.id,o])),span=clip(now-(w.farAt??now-.5),.15,2.5),list=[]
    for(let n=0,id=0;n<count;n++) {
      id+=r.var()
      const x=r.i16()/32,y=r.i16()/32,before=old.get(id)
      let design,angle
      if(detail) {design=known(w,r.var());angle=r.u8()/255*TAU} else {
        const code=r.u8()
        design=stub(code&127,code&128 ? lit : 0)
      }
      if(!design) continue
      const p=before ? place(w,before) : {x,y}
      list.push({id,design,x,y,ox:p.x,oy:p.y,angle,seen:now,span})
    }
    Object.assign(w,{farSeq:seq,farAt:now,sleepers:list})
    if(tick>w.tick) Object.assign(w,{tick,beat,time:tick*DT,tide:beat*DT})
    return true
  } catch {return false}
}

// --- the whole ocean, for the next host ---
async function squeeze(bytes,stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}
function base64(bytes) {
  let s=''
  for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
}
function scribe(w,keep) {
  const out=new Writer(65536),groups=new Map()
  for(const list of [w.sleepers,w.animals]) for(const o of list) if(!o.owner && (keep===1 || o.id%100<100*keep)) {
    if(!groups.has(o.design)) groups.set(o.design,[])
    groups.get(o.design).push(o)
  }
  const line=new Set()
  for(const d of groups.keys()) for(let c=w.clans.get(d.clan);c && !line.has(c);c=w.clans.get(c.parent)) line.add(c)
  const body=d=>{
    out.u8(roles.indexOf(d.role));out.var(d.clan??0);out.u8(d.genome.length)
    for(const g of d.genome) {
      out.u8(g.parent+1);out.u8(g.r*100);out.u16((g.angle/TAU+1)*32767)
      let mask=0
      for(const [i,n] of g.genes.entries()) if(n) mask|=1<<i
      out.u16(mask)
      for(const n of g.genes) if(n) out.u8(n)
    }
  }
  out.u8(1);out.u32(w.serial);out.u32(w.rng.state());out.u32(w.beat);out.u32(w.tick);out.u32(w.births);out.u32(w.deaths)
  out.u32(w.clan);out.u8(w.record)
  out.var(line.size)
  for(const c of line) {
    out.var(c.id);out.var(c.parent);out.var(c.born);out.var(c.peak);out.u8(roles.indexOf(c.role));out.u8(+!!c.known);out.text(c.name)
    body(c.design)
  }
  out.var(groups.size)
  for(const [d,list] of groups) {
    body(d)
    out.var(list.length)
    for(const o of list) {
      out.var(o.id);out.i16(o.x*32);out.i16(o.y*32);out.u8(o.energy*2.55);out.var(o.gen??1);out.var(w.tide-(o.born??0));out.var(o.kids??0)
    }
  }
  out.text(JSON.stringify({log:w.log,news:w.news}))
  return out.bytes
}
export async function pack(w,limit=170000) {
  for(let keep=1;;keep*=.7) {
    const text=base64(await squeeze(scribe(w,keep),new CompressionStream('deflate-raw')))
    // An unusually varied ocean thins out a little when the host changes.
    if(text.length<=limit || keep<.1) return text
  }
}
export async function unpack(save,text) {
  const r=new Reader(await squeeze(Uint8Array.from(atob(text),c=>c.charCodeAt(0)),new DecompressionStream('deflate-raw')))
  if(r.u8()!==1) throw Error('Unknown ocean')
  const w=expanse(save.rules)
  w.sleepers=[]
  for(const i of w.land) w.life[i]=[]
  w.clans.clear();w.names.clear()
  w.serial=r.u32();w.rng=stream(r.u32());w.beat=r.u32();w.tick=r.u32();w.births=r.u32();w.deaths=r.u32()
  w.tide=w.beat*DT;w.time=w.tick*DT
  w.clan=r.u32();w.record=r.u8()
  const body=()=>{
    const role=roles[r.u8()],clan=r.var()
    const genome=Array.from({length:r.u8()},()=>{
      const parent=r.u8()-1,size=r.u8()/100,angle=(r.u16()/32767-1)*TAU,mask=r.u16()
      return cell(TYPES.map((_,i)=>mask&1<<i ? r.u8() : 0),size,parent,angle)
    })
    if(!validGenome(genome) || issue({role,genome})) throw Error('Bad body')
    return {role,genome,clan,brain:w.minds[role]}
  }
  for(let n=r.var();n>0;n--) {
    const c={id:r.var(),parent:r.var(),born:r.var(),peak:r.var(),role:roles[r.u8()],known:!!r.u8(),name:r.text(),count:0}
    c.design=body()
    w.clans.set(c.id,c)
    w.names.add(c.name)
  }
  for(let n=r.var();n>0;n--) {
    const design=body()
    for(let k=r.var();k>0;k--) {
      const id=r.var(),x=r.i16()/32,y=r.i16()/32,extra={id,energy:Math.max(1,r.u8()/2.55),gen:r.var(),born:w.tide-r.var(),kids:r.var()}
      const serial=w.serial
      if(w.life[at(w,x,y)]) settle(w,design,x,y,extra)
      w.serial=serial
    }
  }
  const {log,news}=JSON.parse(r.text())
  w.log=log;w.news=news
  survey(w)
  return w
}
// The new host has seen the water around its own swimmer more recently than
// the last save.
export function refresh(w,view) {
  const mine=new Map(w.sleepers.map(r=>[r.id,r]))
  for(const o of view.animals) {
    const r=!o.owner && mine.get(o.id)
    if(!r || !w.life[at(w,o.x,o.y)]) continue
    const list=w.life[r.i]
    list.splice(list.indexOf(r),1)
    Object.assign(r,{x:o.x,y:o.y,ox:o.x,oy:o.y,energy:o.energy,i:at(w,o.x,o.y)})
    w.life[r.i].push(r)
  }
  w.tick=Math.max(w.tick,view.tick)
  w.time=w.tick*DT
}
