import { DT,dna } from './sea.js'
import { TAU } from './body.js'
import { distance } from './species.js'

// A new generation has to be earned in the water. The mother lays an egg,
// swims three laps around it to warm it up and keeps predators away.
export const LAPS=3
export const BITES=3        // bites an egg survives
export const FULL=LAPS*TAU
const PACE=1.8              // radians of warming per second, at most
const LEASH=30
export const SHELL=.62
export const orbit=o=>o.body.radius+3.2
export const eggOf=w=>w.player && w.eggs.find(e=>e.mother===w.player.id)
export const laps=e=>Math.min(LAPS,Math.abs(e.turn)/TAU)
export const warm=e=>!!e && Math.abs(e.turn)>=FULL

export function lay(w,o) {
  if(w.eggs.some(e=>e.mother===o.id)) return false
  // Behind the mother if possible, but never where she cannot swim around it.
  const free=side=>{
    const a=o.angle+Math.PI+side,d=o.body.radius+1
    const spot={x:o.x+d*Math.cos(a),y:o.y+d*Math.sin(a)}
    if(Math.hypot(spot.x,spot.y)<w.radius-orbit(o) &&
      !w.rocks?.some(r=>distance(r,spot)<r.r+SHELL+1.7*o.body.radius)) return spot
  }
  let spot
  for(const side of [0,.7,-.7,1.5,-1.5,2.4,-2.4,Math.PI]) if(spot=free(side)) break
  if(!spot) return false
  o.energy-=12
  w.eggs.push({mother:o.id,...spot,r:SHELL,turn:0,hp:BITES})
  return true
}

export function tend(w) {
  if(!w.eggs.length) return
  w.eggs=w.eggs.filter(e=>{
    const m=w.animals.find(o=>o.id===e.mother)
    if(!m) return false
    e.sheltered=!!m.sheltered
    if(e.sheltered) {e.bearing=undefined;return true}
    // A rich harvest attracts hunters from further away. The first egg is
    // nearly safe, since a young lineage has nothing to defend it with.
    e.smell=.5*dna(m)
    const d=distance(m,e)
    if(e.hp<=0 || d>LEASH) {
      // Half of this generation's harvest went into the egg.
      m.meals=Math.floor(m.meals/2)
      m.hits=Math.floor(m.hits/2)
      m.sun/=2
      w.events.push({x:e.x,y:e.y,kind:'death',at:w.time})
      return false
    }
    // Only full laps count. Turning back unwinds what was gained.
    const bearing=Math.atan2(m.y-e.y,m.x-e.x)
    if(!warm(e) && d<orbit(m) && e.bearing!==undefined) {
      const swept=Math.atan2(Math.sin(bearing-e.bearing),Math.cos(bearing-e.bearing))
      e.turn+=Math.max(-PACE*DT,Math.min(PACE*DT,swept))
      if(Math.abs(e.turn)>FULL) e.turn=FULL*Math.sign(e.turn)
    }
    e.bearing=bearing
    for(const o of w.animals) {
      const dx=o.x-e.x,dy=o.y-e.y,contact=e.r+.7*o.body.radius
      if(o.sheltered || Math.abs(dx)>=contact || Math.abs(dy)>=contact) continue
      const gap=Math.hypot(dx,dy)||.01
      if(gap<contact) {o.x+=dx*(contact/gap-1);o.y+=dy*(contact/gap-1)}
    }
    return true
  })
}
