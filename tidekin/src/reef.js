import { bay,dna,library,randomPoint,scatter } from './bay.js'
import { ocean } from './ecosystem.js'
import { flow,settle } from './tides.js'
import { REEF,engine } from './worlds.js'
import { spawn,step } from './sea.js'
import { distance,habitats,roles,issue } from './species.js'
import { cell,TAU } from './body.js'
import { cost } from './points.js'
import { eggOf,lay,tend,warm } from './egg.js'

// A voice room has a single habitat. The first swimmer's choice of training
// course must not change the water for everyone else.
export function reef(seed) {
  const w=bay(seed)
  w.roster=new Map()
  w.pvp=false
  w.layout=1
  w.colonies=0
  w.stock=w.animals.map((o,i)=>{
    o.slot=i
    return {design:o.design,origin:o.origin}
  })
  return w
}

// Larger maps are the same kind of ocean as in a solo game, shared by the
// channel. Where life evolves, it does so faster beyond the horizon, so that
// an evening is long enough to notice.
const RUSH=4
export function expanse(rules,{empty=false}={}) {
  return Object.assign(ocean(rules.seed,library,{...engine(rules),empty}),
    {roster:new Map(),pvp:false,layout:1,epoch:1,colonies:0,choice:rules})
}
export const sharedWorld=rules=>rules.size===REEF ? reef(rules.seed) : expanse(rules)

// Send only the selected body. Never send the account's catalog, the
// training history or the learned weights of a manually controlled player.
export function packDesign(d) {
  const preset=library.findIndex(s=>s.id===d.id)
  return [preset<0 ? d.name : preset,roles.indexOf(d.role),habitats.indexOf(d.habitat),
    d.genome.map(g=>[g.parent,Math.round(g.r*100),g.angle,...g.genes])]
}
export function unpackDesign(data) {
  if(!Array.isArray(data) || data.length!==4) return
  const [type,role,habitat,parts]=data
  if(!Number.isInteger(role) || !roles[role] || !Number.isInteger(habitat) || !habitats[habitat] ||
    !Array.isArray(parts) || !parts.length || parts.length>8 ||
    !parts.every(p=>Array.isArray(p) && p.length===13 && Number.isInteger(p[1]))) return
  const d={role:roles[role],habitat:habitats[habitat],
    genome:parts.map(([parent,r,angle,...genes])=>cell(genes,r/100,parent,angle))}
  if(Number.isInteger(type) && library[type]) d.id=library[type].id
  else if(typeof type==='string' && type.trim() && type.length<=26) {
    d.id='custom-reef'
    d.name=type
  } else return
  if(!issue(d)) return d
}

export function perspective(w,id) {
  const player=w.roster.get(id)
  if(!player) return
  const generation=player.generation
  return {...w,player,generation,goal:4+4*generation}
}

export const mayLay=w=>w.generation<3 && !eggOf(w) && dna(w.player)>=w.goal && w.player.energy>=25
export const mayEvolve=w=>w.generation<3 && warm(eggOf(w))
export function settleEgg(w,owner,actorId) {
  const view=perspective(w,owner)
  return !!view && view.player.id===actorId && (!!eggOf(view) || (mayLay(view) && lay(w,view.player)))
}

function nest(w,avoid) {
  const others=[...w.roster.values()].filter(o=>o!==avoid && !o.sheltered)
  const anchor=others[0]
  if(!anchor) return {x:0,y:0}
  let best,score=-Infinity
  for(let i=0;i<32;i++) {
    const a=1.57+i*2.4,r=Math.min(17,3.8+.45*i)
    const p={x:anchor.x+Math.cos(a)*r,y:anchor.y+Math.sin(a)*r}
    if(Math.hypot(p.x,p.y)>w.radius-3 || w.atlas?.solid(p.x,p.y,1.6)) continue
    const nearest=Math.min(...others.map(o=>distance(o,p)-o.body.radius))
    const quality=Math.min(2.5,nearest)-.17*r
    if(quality>score) {score=quality;best=p}
    if(nearest>=2.5) break
  }
  return best??{x:0,y:0}
}
function hatch(w,owner,design,location,generation) {
  const o=spawn(w,design,location.x,location.y,location.angle??0,'kin')
  o.owner=owner
  o.generation=generation
  o.start=w.time
  o.protectedUntil=w.time+3
  w.roster.set(owner,o)
  w.layout++
  return o
}
export function join(w,owner,design) {
  if(w.roster.has(owner) || issue(design)) return false
  // Late arrivals can appear next to a predator already chasing a friend.
  const o=hatch(w,owner,design,nest(w),1)
  o.protectedUntil=w.time+12
  return true
}
export function leave(w,owner) {
  if(!w.roster.delete(owner)) return false
  w.animals=w.animals.filter(o=>o.owner!==owner)
  w.layout++
  return true
}
export function evolve(w,owner,actorId,design) {
  const view=perspective(w,owner)
  // The host checks the bill. Unspent DNA ends with the generation, so
  // selling parts cannot pay for the colony.
  if(!view || view.player.id!==actorId || !mayEvolve(view) || issue(design) ||
      cost(view.player.design,design)>dna(view.player)) return false
  const p=view.player,egg=eggOf(view)
  w.animals=w.animals.filter(o=>o!==p)
  w.eggs=w.eggs.filter(e=>e!==egg)
  const child=hatch(w,owner,design,{x:egg.x,y:egg.y,angle:p.angle},p.generation+1)
  child.energy=Math.min(100,p.energy/2+32)
  child.sheltered=p.sheltered
  return true
}

// Unlike the finite solo adventure, the channel keeps its reef when someone
// reaches the goal or dies. Only that swimmer starts a new generation.
// `eyes` are the cameras of members who only watch.
export function swimTogether(w,controls,eyes=[]) {
  if(!w.roster.size) return
  let active=0,changed=false
  for(const [id,p] of w.roster) {
    const resting=!controls.has(id)
    if(!!p.sheltered!==resting) changed=true
    p.sheltered=resting
    if(p.sheltered) {
      p.vx=p.vy=p.speed=0
      p.strike=null
      continue
    }
    active++
    p.lastMeals=p.meals
    p.lastHits=p.hits
  }
  if(!active && !eyes.length) {
    if(changed) w.layout++
    return
  }
  if(w.atlas) flow(w,controls)
  else step(w,controls)
  tend(w)
  for(const [id,p] of w.roster) {
    if(p.sheltered) continue
    if(p.energy<=0) {
      const fresh=hatch(w,id,p.design,nest(w,p),p.generation)
      fresh.respawned=true
      continue
    }
    // Biting another swimmer must not give the victim a team energy bonus.
    if(p.meals>p.lastMeals || (p.hits>p.lastHits && p.pvpHit!==w.tick)) {
      for(const ally of w.roster.values()) {
        if(p===ally || ally.sheltered || ally.energy<=0 || distance(p,ally)>6) continue
        ally.energy=Math.min(100,ally.energy+2)
        ally.helped=w.time
      }
    }
    if(p.generation===3 && dna(p)>=16) {
      w.colonies++
      p.generation=1
      p.meals=p.hits=p.sun=0
      p.energy=100
    }
  }
  if(w.atlas) {
    const near=[...w.roster.values()].filter(p=>!p.sheltered)
    settle(w,[...near,...eyes],w.rules.evolving ? RUSH : 1)
    return
  }
  if(w.tick%30===0) {
    const target=Math.min(360,80+6*active)
    for(let i=0;i<Math.ceil(active/2) && w.food.length<target;i++) scatter(w)
    if(w.food.length>target+20) w.food.splice(0,w.food.length-target)
  }
  if(w.tick%90===0) {
    const slots=new Set(w.animals.map(o=>o.slot))
    const slot=w.stock.findIndex((_,i)=>!slots.has(i))
    if(slot<0) return
    const {design,origin}=w.stock[slot]
    let spot
    for(let i=0;i<20;i++) {
      spot=randomPoint(w)
      if(![...w.roster.values()].some(p=>distance(spot,p)<8)) break
    }
    const o=spawn(w,design,spot.x,spot.y,w.rng()*TAU,origin)
    o.slot=slot
  }
}
