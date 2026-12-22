import { library,dna } from './bay.js'
import { distance,issue } from './species.js'
import { DT,spawn,step } from './sea.js'
import { background,follow,ocean,tally,wake } from './ecosystem.js'
import { biomes } from './atlas.js'
import { cost } from './points.js'
import { eggOf,lay,tend,warm } from './egg.js'

// The solo game. One lineage spreads over an ocean that carries on without it.
export function adventure(seed,design=library[0]) {
  const w=ocean(seed,library)
  w.player=enlist(w,spawn(w,design,0,0,0,'kin'),1)
  w.player.protectedUntil=12
  w.generation=1
  w.goal=8
  w.saved=0
  w.settled=new Set()
  w.totals={meals:0,hits:0,sun:0}
  follow(w,w.player)
  for(let i=0;i<5;i++) w.food.push({x:2.8+1.25*i,y:-.39*i})
  w.lineage=1
  return w
}
function enlist(w,o,line) {
  o.kin=true
  o.line=line
  o.start=w.time
  return o
}
export const waters=w=>w.atlas.biome(w.player.x,w.player.y)
// DNA to spend: this generation's harvest and whatever the last one left over.
export const purse=w=>(w.saved??0)+dna(w.player)
export const canLay=w=>!w.over && !eggOf(w) && dna(w.player)>=w.goal && w.player.energy>=25
export const canDivide=w=>!w.over && warm(eggOf(w))
export const nest=w=>canLay(w) && lay(w,w.player)

export function divide(w,design) {
  const p=w.player,egg=eggOf(w)
  if(!canDivide(w) || issue(design)) return false
  const price=cost(p.design,design)
  if(price>purse(w)) return false
  w.saved=purse(w)-price
  bank(w,p)
  p.energy*=.5
  p.previous=null
  p.meals=p.hits=p.sun=0
  const child=enlist(w,spawn(w,design,egg.x,egg.y,p.angle,'kin'),w.generation+1)
  child.energy=Math.min(100,p.energy+32)
  child.protectedUntil=w.time+2
  child.q.set(p.design.role===design.role ? p.q : library.find(d=>d.role===design.role).brain.q)
  w.eggs=[]
  w.player=child
  w.generation++
  w.goal=Math.min(56,w.goal+8)
  const home=waters(w)
  w.founded=w.settled.has(home) ? null : {biome:home,at:w.time}
  // A first colony starts with siblings, so new waters get a foothold.
  if(w.founded) for(const side of [-1,1]) {
    const a=p.angle+side*1.9,d=p.body.radius+child.body.radius
    const sibling=enlist(w,spawn(w,design,p.x+d*Math.cos(a),p.y+d*Math.sin(a),a,'kin'),w.generation)
    sibling.q.set(child.q)
  }
  w.settled.add(home)
  if(w.settled.size===biomes.length && !w.won) w.won=w.time
  return true
}
function bank(w,o) {
  w.totals.meals+=o.meals
  w.totals.hits+=o.hits
  w.totals.sun+=o.sun
}

// Take over a living relative, wherever in the ocean it is. Prefer the
// youngest body, then the closest swimmer.
function inherit(w) {
  const lost=w.player
  let heir=null
  for(const o of [...w.animals,...w.sleepers]) if(o.kin && o.energy>0 && o!==lost &&
    (!heir || o.line>heir.line || (o.line===heir.line && distance(lost,o)<distance(lost,heir)))) heir=o
  bank(w,lost)
  if(!heir) {w.over='lost';return}
  w.player=heir.body ? heir : wake(w,heir)
  const o=w.player
  o.previous=null
  o.energy=Math.max(45,o.energy)
  o.protectedUntil=w.time+3
  o.meals=o.hits=o.sun=0
  w.recovered=w.time
  follow(w,o)
}

export function advance(w,control) {
  if(w.over) return
  const present=w.animals
  step(w,control)
  for(const o of present) if(o.energy<=0) {
    w.deaths++
    // step() leaves one piece of meat. Larger animals feed more mouths.
    for(let n=1;n<Math.min(7,o.body.fullMass/1.6);n++) {
      const a=n*2.4,r=.5*o.body.radius
      w.food.push({x:o.x+r*Math.cos(a),y:o.y+r*Math.sin(a),dead:true})
    }
  }
  // Leaves use a pool up. It fills again while nobody basks in it.
  for(const z of w.suns) {
    let users=0
    for(const o of w.animals) if(o.body.leaf && distance(o,z)<z.r) users++
    z.r=users ? Math.max(0,z.r-.16*DT*users) : Math.min(z.full,z.r+.045*DT)
  }
  if(w.player.energy<=0) {w.eggs=[];inherit(w)}
  else tend(w)
  if(w.over) return
  if(w.tick%6===0) follow(w,w.player)
  background(w)
  if(w.tick%30===0) {
    breed(w)
    w.lineage=tally(w).kin
  }
}
function breed(w) {
  if(w.animals.length>40) return
  for(const o of w.animals) {
    if(o===w.player || o.energy<88 || w.rng()>.02 || o.body.active.length<o.body.parts.length) continue
    o.energy*=.5
    const child=spawn(w,o.design,o.x-Math.cos(o.angle)*o.body.radius,o.y-Math.sin(o.angle)*o.body.radius,o.angle+Math.PI,o.origin)
    Object.assign(child,{energy:o.energy,kin:o.kin,line:o.line,start:w.time})
    child.q.set(o.q)
    w.births++
    return
  }
}
