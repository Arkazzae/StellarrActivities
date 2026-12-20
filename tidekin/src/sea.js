import { anatomy } from './body.js'
import { flex } from './softbody.js'
import { attributes, clamp, distance, stream } from './species.js'

export const DT=1/30
export const ACTIONS=['drift','feed','light','evade','pursue','bite']
export const POLICY_SIZE=2*2*2*3*2*ACTIONS.length
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a))
const controlled=(w,o)=>!!o.owner || o===w.player
const nearest=(o,list,limit,filter=()=>true)=>{
  let best=null
  for(const candidate of list) {
    if(candidate===o || !filter(candidate)) continue
    const d=distance(o,candidate)
    if(d<limit) {best=candidate;limit=d}
  }
  return best
}
export function tank(seed,habitat='lagoon',radius=13) {
  return {seed,rng:stream(seed),radius,habitat,time:0,tick:0,animals:[],food:[],suns:[],events:[],serial:0}
}

export function spawn(w,design,x,y,angle=0,origin='native') {
  const b=anatomy(design.genome,[],true)
  const o={id:++w.serial,design,origin,body:b,stats:attributes(b),x,y,angle,pa:angle,speed:0,spin:0,
    vx:0,vy:0,energy:83,meals:0,hits:0,sun:0,damage:0,misses:0,stun:0,toxin:0,
    cooldown:0,recharge:0,mealWait:0,strike:null,action:0,mind:{push:0},
    q:Float64Array.from(design.brain?.q??new Float64Array(POLICY_SIZE)),learned:0}
  w.animals.push(o)
  return o
}
export function point(o,p) {
  const c=Math.cos(o.angle),s=Math.sin(o.angle)
  return {x:o.x+c*p.x-s*p.y,y:o.y+s*p.x+c*p.y}
}
export function rebuild(o) {
  o.body=anatomy(o.design.genome,o.body.parts,true)
  o.stats=attributes(o.body)
  o.strike=null
}
function event(w,o,kind) {
  w.events.push({x:o.x,y:o.y,kind,at:w.time})
}
function wound(w,o,p,amount) {
  const loss=amount*(1-.82*Math.sqrt(p.armor))
  o.damage+=loss
  o.energy-=loss
  o.stun=.16
  p.hit={at:w.time-.17,wound:0,priorLoss:0,priorScar:0,direction:o.angle,size:p.r,blocked:p.armor}
  if(o.body.active.length>1) {
    p.hp=Math.max(0,p.hp-loss/32)
    if(!p.hp) {
      p.growth=0
      rebuild(o)
    }
  }
  event(w,o,'hit')
}

function chomp(w,o) {
  const {part,aim,pvp}=o.strike
  o.strike=null
  let victim,soft,reach=1.28+part.r
  const head=point(o,part)
  for(const other of w.animals) {
    // A player bite must be legal both at wind-up and on contact.
    if(other.sheltered || (o.owner && other.owner && !(pvp && w.pvp))) continue
    if(o===other || other.energy<=0 || other.protectedUntil>w.time || distance(o,other)>o.body.radius+other.body.radius+1.5) continue
    for(const p of other.body.active) {
      const q=point(other,p)
      const gap=distance(head,q)-p.r
      if(gap>reach || Math.abs(turn(Math.atan2(q.y-head.y,q.x-head.x)-aim))>1.17) continue
      victim=other
      soft=p
      reach=gap
    }
  }
  if(!victim) {o.misses++;o.stun=.24;return}
  const amount=14+27*Math.sqrt(part.j)*part.r
  wound(w,victim,soft,amount)
  if(o.owner && victim.owner) {
    o.pvpHit=w.tick
    o.protectedUntil=0
  }
  if(controlled(w,victim)) victim.protectedUntil=w.time+1.5
  if(part.poison) victim.toxin=Math.max(victim.toxin,4*Math.sqrt(part.poison))
  if(soft.poison) o.toxin=Math.max(o.toxin,4*Math.sqrt(soft.poison))
  o.energy=Math.min(100,o.energy+12*o.body.digestion)-23*Math.sqrt(soft.spikes)
  o.hits++
  part.strike.tissue=soft.shares.indexOf(Math.max(...soft.shares))
}

function swim(w,o,input) {
  o.pa=o.angle
  for(const key of ['cooldown','stun','recharge','mealWait']) o[key]=Math.max(0,o[key]-DT)
  const b=o.body,s=o.stats
  const windup=!!o.strike
  const aim=input.angle??o.angle
  const spin=clamp(turn(aim-o.angle)*7,-s.turn,s.turn)
  o.spin=windup || o.stun || !b.motor ? 0 : spin
  o.angle+=o.spin*DT
  const c=Math.cos(o.angle),d=Math.sin(o.angle)
  if(input.dash && !o.recharge && b.motor && !windup && !o.stun && o.energy>3) {
    o.recharge=s.dash
    o.energy-=2
    o.vx+=c*26;o.vy+=d*26
    o.jetTick=w.time
    event(w,o,'dash')
  }
  if(input.bite && b.jaw && !o.cooldown && !o.stun && !windup) {
    const part=b.active.filter(p=>p.j).sort((a,b)=>b.j-a.j)[0]
    const wait=controlled(w,o) ? .14 : .43
    o.strike={part,aim:o.angle,at:w.time+wait,pvp:!!(o.owner && w.pvp)}
    part.strike={at:w.time+wait-.17,aim:o.angle,tissue:0}
    o.cooldown=wait+1.05
    o.energy-=1
  }
  const push=o.stun || o.strike ? 0 : input.push??0
  o.mind.push=push
  const response=input.brake ? .55 : .18
  o.vx+=(c*s.speed*push-o.vx)*response
  o.vy+=(d*s.speed*push-o.vy)*response
  o.speed=Math.hypot(o.vx,o.vy)
  o.x+=DT*o.vx
  o.y+=DT*(o.vy+(w.habitat==='current'?1.25*Math.cos(.32*o.x+w.time*.8):0))
  if(o.strike && w.time>=o.strike.at) chomp(w,o)
  if(o.body.shape && w.tick%7===0) flex(o,w.time)
  for(const p of o.body.parts) if(!p.hp) {
    p.growth+=DT/7
    if(p.growth>=1) {p.hp=1;p.growth=0;rebuild(o)}
  }
  o.toxinTicks=o.toxin>0
  o.toxin=Math.max(0,o.toxin-DT)
  const sun=w.suns.some(z=>distance(z,o)<z.r)
  const harvest=sun ? 9*b.leaf/b.fullMass : 0
  if(harvest) o.sun+=DT
  o.energy=Math.min(100,o.energy+DT*(harvest-s.upkeep-.16*push-(o.toxin ? 5 : 0)))
  if(!o.mealWait && o.energy>0) for(const f of w.food) {
    if(f.eaten || distance(f,o)>o.body.radius+.4) continue
    const p=o.body.active.find(p=>(p.m||p.j) && distance(point(o,p),f)<p.r+.4)
    if(!p) continue
    f.eaten=true
    o.meals++
    o.mealWait=.23
    const pos=point(o,p)
    p.snack={at:w.time,dx:f.x-pos.x,dy:f.y-pos.y,aim:o.angle,dead:!!f.dead}
    const value=f.dead ? (p.j+.25*p.m)*o.body.digestion : p.m+.25*p.j
    o.energy=Math.min(100,o.energy+26*value)
    event(w,f,'eat')
    break
  }
}

export function sense(w,o) {
  const sight=o.stats.sight
  const food=(o.body.mouth || o.body.jaw) && nearest(o,w.food,sight,f=>!f.eaten)
  const sun=o.body.leaf && nearest(o,w.suns,sight+3)
  const danger=o.design.role!=='hunt' && nearest(o,w.animals,5,a=>!a.sheltered && a.body.jaw && a.energy>0 && a.design.role==='hunt')
  const target=o.body.jaw && nearest(o,w.animals,sight,a=>!a.sheltered && a.energy>0 &&
    (controlled(w,a) ? !(a.protectedUntil>w.time) : a.design.role!=='hunt'))
  const lit=!!sun && distance(o,sun)<sun.r
  const proximity=!target ? 0 : distance(o,target)<o.body.radius+target.body.radius+1 ? 2 : 1
  const state=Number(!!food)+2*Number(lit)+4*Number(!!danger)+8*proximity+24*Number(o.cooldown>0)
  const choices=[0]
  if(food && (o.body.mouth || o.body.jaw)) choices.push(1)
  if(sun && o.body.leaf) choices.push(2)
  if(danger) choices.push(3)
  if(target && o.body.jaw) {
    choices.push(4)
    if(!o.cooldown) choices.push(5)
  }
  return {food,sun,lit,danger,target,state,choices}
}

function choose(q,s,rng,explore) {
  if(rng()<explore) return s.choices[Math.floor(rng()*s.choices.length)]
  let best=-Infinity,action=0
  // Break ties without favouring the first available primitive.
  for(const a of s.choices) {
    const v=q[s.state*6+a]+rng()*1e-6
    if(v>best) {best=v;action=a}
  }
  return action
}
const dist=(o,t)=>t ? distance(o,t) : 0
function snapshot(o,s) {
  return {energy:o.energy,damage:o.damage,meals:o.meals,sun:o.sun,hits:o.hits,misses:o.misses,
    food:dist(o,s.food),light:dist(o,s.sun),danger:dist(o,s.danger),prey:dist(o,s.target)}
}

// Learn from observed changes after the action, never from an action label.
// Progress is relative to the same target, even if a closer one appeared.
export function credit(o,next,terminal=false) {
  if(!o.previous || !o.rate) return
  const {sense:s,before:b,action}=o.previous
  const closer=(target,d)=>clamp(d-dist(o,target),-2,2)
  const safe=-closer(s.danger,b.danger)
  const role=o.design.role
  const task=role==='graze' ? 8*(o.meals-b.meals)+.45*closer(s.food,b.food) :
    role==='bask' ? 6*(o.sun-b.sun)+.65*closer(s.sun,b.light) :
    10*(o.hits-b.hits)+.46*closer(s.target,b.prey)-2*(o.misses-b.misses)
  const reward=task+.38*safe+.06*(o.energy-b.energy)-.3*(o.damage-b.damage)-(o.energy<=0?6:0)
  const future=terminal ? 0 : Math.max(...next.choices.map(a=>o.q[next.state*6+a]))
  const index=s.state*6+action
  o.q[index]+=o.rate*(reward+.83*future-o.q[index])
  o.learned++
  o.previous=null
}

export function policy(w,o) {
  if(!o.previous || w.tick%9===1) {
    const s=sense(w,o)
    credit(o,s)
    o.action=choose(o.q,s,w.rng,o.explore??.055)
    o.previous={sense:s,action:o.action,before:snapshot(o,s)}
    o.rate??=.009
  }
  const s=o.previous.sense
  const t=[null,s.food,s.sun,s.danger,s.target,s.target][o.action]
  const angle=t ? Math.atan2(t.y-o.y,t.x-o.x)+(o.action===3 ? Math.PI : 0) : o.angle+.13*Math.sin(w.time+o.id)
  return {angle,push:o.action===2 && dist(o,t)<t.r*.55 ? 0 : t ? 1 : .24,
    bite:o.action===5,dash:o.action===3 && dist(o,t)<4}
}

export function step(w,control={}) {
  w.tick++
  w.time=w.tick*DT
  const commands=w.animals.map(o=>o.owner ? control.get(o.owner)??{} :
    o===w.player ? control : o.script ? o.script(w,o) : policy(w,o))
  for(const [i,o] of w.animals.entries()) if(o.energy>0 && !o.sheltered) swim(w,o,commands[i])
  for(const [i,o] of w.animals.entries()) {
    if(o.energy<=0) {
      credit(o,null,true)
      w.food.push({x:o.x,y:o.y,dead:true})
      event(w,o,'death')
      continue
    }
    if(o.sheltered) continue
    for(let j=0;j<i;j++) {
      const p=w.animals[j],d=distance(o,p)||.01
      if(p.sheltered || p.energy<=0) continue
      const contact=(p.body.radius+o.body.radius)*.76
      if(d<contact) {
        const push=.42*(contact-d)/d
        const dx=(o.x-p.x)*push,dy=(o.y-p.y)*push
        o.x+=dx;o.y+=dy;p.x-=dx;p.y-=dy
      }
    }
    const r=Math.hypot(o.x,o.y),limit=w.radius-o.body.radius
    if(r>limit) {o.x*=limit/r;o.y*=limit/r}
  }
  w.animals=w.animals.filter(o=>o.energy>0)
  w.food=w.food.filter(f=>!f.eaten)
  w.events=w.events.filter(e=>w.time-e.at<.55)
}
