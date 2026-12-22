import { DT, POLICY_SIZE, grow, rebuild, spawn } from './sea.js'
import { flex } from './softbody.js'
import { stream } from './species.js'
import { BITES,SHELL } from './egg.js'
import { reef, packDesign, unpackDesign } from './reef.js'

// Position and time are thousandths of a world unit and seconds. Layouts
// (genomes and SDK identities) travel only with a checkpoint, never per tick.
const milli=x=>Math.round(x*1000)
const whole=n=>Number.isSafeInteger(n) && n>=0
const effects=['eat','hit','dash','death']

function swimmer(o,time) {
  const part=o.body.parts.find(p=>p.strike && time-p.strike.at<.7)
  const meal=o.body.active.find(p=>p.snack && time-p.snack.at<.51)
  // Keep the original 0 (animation only) and 1 (hunting) codes for old saves.
  const attack=o.strike?.pvp ? 2 : +!!o.strike
  return [o.id,o.slot??-1,milli(o.x),milli(o.y),milli(o.angle),milli(o.vx),milli(o.vy),
    milli(o.energy),o.meals,o.hits,milli(o.sun),o.generation??0,+!!o.sheltered,
    milli(o.cooldown),milli(o.recharge),milli(o.stun),milli(o.toxin),milli(o.mealWait),
    milli(o.protectedUntil??0),milli(o.start??-10),milli(o.jetTick??-10),milli(o.helped??-10),+!!o.respawned,
    o.body.parts.map(p=>p.hp ? Math.max(1,milli(p.hp)) : -milli(p.growth)),
    part ? [part.index,milli(part.strike.at),milli(part.strike.aim),part.strike.tissue,attack] : [],
    meal ? [meal.index,milli(meal.snack.at),milli(meal.snack.dx),milli(meal.snack.dy),milli(meal.snack.aim),+meal.snack.dead] : []]
}

export function frame(w) {
  return {layout:w.layout,tick:w.tick,serial:w.serial,rand:w.rng.state(),colonies:w.colonies,
    animals:w.animals.map(o=>swimmer(o,w.time)),
    food:w.food.map(p=>[milli(p.x),milli(p.y),+!!p.dead]),
    eggs:w.eggs.map(e=>[e.mother,milli(e.x),milli(e.y),milli(e.turn),e.hp]),
    events:w.events.slice(-40).map(e=>[milli(e.x),milli(e.y),effects.indexOf(e.kind),milli(e.at)])}
}

export function checkpoint(w) {
  return {version:1,seed:w.seed,pvp:w.pvp,frame:frame(w),
    crew:[...w.roster].map(([id,o])=>[id,o.id,packDesign(o.design)]),
    brains:w.animals.filter(o=>!o.owner).map(o=>[o.id,Array.from(o.q,milli)])}
}

function apply(o,row,first,tick) {
  const [id,,x,y,a,vx,vy,energy,meals,hits,sun,generation,asleep,cooldown,recharge,stun,
    toxin,mealWait,until,start,jet,helped,respawned,health,attack,meal]=row
  o.id=id
  o.pa=o.angle
  o.spin=first ? 0 : (a/1000-o.angle)*12
  o.x=x/1000;o.y=y/1000;o.angle=a/1000
  o.vx=vx/1000;o.vy=vy/1000;o.speed=Math.hypot(o.vx,o.vy)
  o.energy=energy/1000;o.meals=meals;o.hits=hits;o.sun=sun/1000
  o.generation=generation;o.sheltered=!!asleep
  o.cooldown=cooldown/1000;o.recharge=recharge/1000;o.stun=stun/1000
  o.toxin=toxin/1000;o.toxinTicks=toxin>0;o.mealWait=mealWait/1000
  o.protectedUntil=until/1000;o.start=start/1000;o.jetTick=jet/1000
  o.helped=helped/1000;o.respawned=!!respawned
  if(o.owner) grow(o)
  let changed=false
  for(const p of o.body.parts) {
    const n=health[p.index]
    if(!!p.hp!==(n>0)) changed=true
    p.hp=Math.max(0,n/1000)
    p.growth=Math.max(0,-n/1000)
    p.strike=p.snack=null
  }
  if(changed) rebuild(o)
  o.strike=null
  if(attack.length) {
    const [i,at,aim,tissue,active]=attack
    const part=o.body.parts[i]
    part.strike={at:at/1000,aim:aim/1000,tissue}
    if(active && part.hp && part.j) o.strike={part,aim:aim/1000,at:at/1000+.17,pvp:active===2}
  }
  if(meal.length) {
    const [i,at,dx,dy,aim,dead]=meal
    o.body.parts[i].snack={at:at/1000,dx:dx/1000,dy:dy/1000,aim:aim/1000,dead:!!dead}
  }
  if(o.body.shape && !first) flex(o,tick*DT)
}

const numbers=(row,size)=>Array.isArray(row) && row.length===size && row.every(Number.isSafeInteger)
function validBody(row,size) {
  const [health,attack,meal]=row.slice(23)
  return numbers(health,size) && health.every(n=>Math.abs(n)<=1000) && health.some(n=>n>0) &&
    Array.isArray(attack) && (!attack.length || (numbers(attack,5) && whole(attack[0]) && attack[0]<size &&
      whole(attack[3]) && attack[3]<10 && whole(attack[4]) && attack[4]<=2)) &&
    Array.isArray(meal) && (!meal.length || (numbers(meal,6) && whole(meal[0]) && meal[0]<size))
}

// Validate the complete message before changing the scene. ID reuse or
// partial packets must not move one account's camera to another swimmer.
export function readFrame(w,m,first=false) {
  if(!m || m.layout!==w.layout || !whole(m.tick) || (!first && m.tick<=w.tick) ||
     !whole(m.serial) || !whole(m.rand) || !whole(m.colonies) ||
     !Array.isArray(m.animals) || m.animals.length>148 ||
     !Array.isArray(m.food) || m.food.length>600 || !m.food.every(p=>numbers(p,3)) ||
     !Array.isArray(m.eggs??[]) || !Array.isArray(m.events) || m.events.length>40 || !m.events.every(e=>numbers(e,4))) return false
  const old=new Map(w.animals.map(o=>[o.id,o]))
  const ids=new Set()
  let players=0
  for(const row of m.animals) {
    if(!Array.isArray(row) || row.length!==26 || !numbers(row.slice(0,23),23)) return false
    const [id,slot,x,y]=row
    const known=old.get(id)
    if(!whole(id) || id>m.serial || ids.has(id) || Math.abs(x)>60000 || Math.abs(y)>60000 ||
      (known && (known.slot??-1)!==slot)) return false
    if(slot===-1) {
      if(!known?.owner || row[11]<1 || row[11]>3) return false
      players++
    } else if(!w.stock[slot]) return false
    const d=known?.design??w.stock[slot].design
    if(!validBody(row,d.genome.length)) return false
    ids.add(id)
  }
  if(players!==w.roster.size) return false
  // Reefs saved before 0.4.0 have no eggs.
  const mothers=new Set(m.animals.filter(row=>row[1]===-1).map(row=>row[0]))
  for(const row of m.eggs??[]) if(!numbers(row,5) || !mothers.delete(row[0]) || row[4]<0 || row[4]>BITES ||
    Math.abs(row[1])>60000 || Math.abs(row[2])>60000) return false
  const bend=!first && Math.floor(m.tick/7)!==Math.floor(w.tick/7)
  w.animals=m.animals.map(row=>{
    const [id,slot]=row
    let o=old.get(id)
    if(!o) {
      const entry=w.stock[slot]
      o=spawn(w,entry.design,0,0,0,entry.origin)
      o.slot=slot
    }
    apply(o,row,!bend,m.tick)
    return o
  })
  w.tick=m.tick;w.time=m.tick*DT
  w.serial=m.serial;w.rng=stream(m.rand)
  w.colonies=m.colonies
  w.food=m.food.map(([x,y,dead])=>({x:x/1000,y:y/1000,dead:!!dead}))
  w.eggs=(m.eggs??[]).map(([mother,x,y,turn,hp])=>({mother,x:x/1000,y:y/1000,r:SHELL,turn:turn/1000,hp}))
  w.events=m.events.map(([x,y,k,at])=>({x:x/1000,y:y/1000,kind:effects[k],at:at/1000}))
  return true
}

export function restore(save) {
  if(save?.version!==1 || !whole(save.seed) || !whole(save.frame?.layout) ||
    (save.pvp!==undefined && typeof save.pvp!=='boolean') ||
    !Array.isArray(save.crew) || save.crew.length>128 || !Array.isArray(save.brains) || save.brains.length>20) return
  const w=reef(save.seed)
  w.pvp=save.pvp===true
  w.animals=[]
  w.layout=save.frame.layout
  for(const data of save.crew) {
    if(!Array.isArray(data)) return
    const [owner,id,body]=data
    const design=unpackDesign(body)
    if(!design || !whole(id) || !owner || typeof owner!=='string' || w.roster.has(owner)) return
    const o=spawn(w,design,0,0,0,'kin')
    o.id=id;o.owner=owner
    w.roster.set(owner,o)
  }
  if(!readFrame(w,save.frame,true)) return
  for(const item of save.brains) {
    if(!Array.isArray(item) || !numbers(item[1],POLICY_SIZE)) return
    const o=w.animals.find(o=>o.id===item[0] && !o.owner)
    if(o) o.q.set(item[1].map(n=>n/1000))
  }
  return w
}
