import { CHUNK,RADIUS,Atlas,hash } from './atlas.js'
import { anatomy,cell,TAU } from './body.js'
import { attributes,clamp,stream } from './species.js'
import { DT,bulk,rebuild,spawn } from './sea.js'
import { evolved,mutated } from './points.js'
import { chronicle,descend,found,survey } from './families.js'

// Every creature in the ocean is an individual. The ones around the player
// run on the full physics. The rest live on as light records which move,
// feed, hunt, breed and die in long strides, and wake up where they got to.
export const WAKE=34
export const SLEEP=43
const STRIDE=45             // ticks between two visits to the same sleeper
const LIMIT=7000
const crowd=[3.4,4.4,3,3.2,2.8] // swimmers one chunk supports, by water
const pellets=[6,8,4,5,4]   // food one chunk supports
const growth=[.085,.12,.06,.075,.05]
const mixture=[[.62,.27,.11],[.66,.16,.18],[.6,.2,.2],[.68,.06,.26],[.66,.04,.3]]
const roles=['graze','bask','hunt']

export const at=(w,x,y)=>{
  const {half,span}=w.atlas
  const i=Math.floor(x/CHUNK)+half,j=Math.floor(y/CHUNK)+half
  return i<0 || j<0 || i>=span || j>=span ? -1 : j*span+i
}
export const corner=(w,i)=>({cx:i%w.atlas.span-w.atlas.half,cy:Math.floor(i/w.atlas.span)-w.atlas.half})
// Distance from a point to the closest edge of a chunk.
function reach(w,i,p) {
  const {cx,cy}=corner(w,i)
  const x=Math.max(cx*CHUNK-p.x,0,p.x-(cx+1)*CHUNK)
  const y=Math.max(cy*CHUNK-p.y,0,p.y-(cy+1)*CHUNK)
  return Math.hypot(x,y)
}

const known=new WeakMap()
export function traits(design) {
  let t=known.get(design)
  if(t) return t
  const b=anatomy(design.genome,[],true),s=attributes(b)
  const armor=b.active.reduce((n,p)=>n+Math.sqrt(p.armor)*p.r*p.r,0)/b.mass
  // Resting between meals evens out most of the cost of a large body.
  t={upkeep:.3+.36*Math.sqrt(s.upkeep),speed:s.speed,radius:b.radius,mass:b.fullMass,
    meal:26*Math.max(...b.active.map(p=>p.m+.25*p.j)),
    light:9*b.leaf/b.fullMass,
    bite:Math.max(...b.active.map(p=>p.j ? 14+27*Math.sqrt(p.j)*p.r : 0)),
    tough:bulk(b)/(1-.82*armor)*(1+.5*Math.sqrt(b.spikes/b.mass))}
  known.set(design,t)
  return t
}

// The first bodies of an ocean in which everything still has to evolve.
const origins=[[60,0,40],[0,66,34],[0,0,38,62]].map((genes,k)=>({role:roles[k],genome:[cell(genes,.8+.05*k)]}))

// `mutation` is the chance that a newborn differs from its parent.
export function ocean(seed,library,{radius=RADIUS,evolving=false,mutation=evolving ? .3 : .06,food=1,empty=false}={}) {
  const rng=stream(hash(seed,3,3))
  const atlas=new Atlas(seed,radius),n=atlas.span**2
  const w={seed,rng,radius,time:0,tick:0,tide:0,animals:[],food:[],suns:[],eggs:[],rocks:[],events:[],serial:0,
    atlas,awake:new Set(),rules:{evolving,mutation,food},
    life:Array(n),larder:new Float32Array(n),lit:new Uint8Array(n),water:new Uint8Array(n).fill(255),seen:new Uint8Array(n),
    sleepers:[],cursor:0,plot:0,beat:0,land:[],births:0,deaths:0}
  chronicle(w)
  w.minds=Object.fromEntries(roles.map((role,k)=>[role,library[k].brain]))
  // A guest in a voice channel only needs the map.
  if(empty) {
    for(let i=0;i<n;i++) {
      const {cx,cy}=corner(w,i)
      if(Math.hypot(cx+.5,cy+.5)*CHUNK<=radius-5) w.water[i]=atlas.chunk(cx,cy).biome
    }
    return w
  }
  // Regional lineages. The further from home, the longer they evolved.
  w.stock=evolving ? [Object.fromEntries(origins.map(d=>[d.role,[found(w,{...d,brain:w.minds[d.role]})]]))] :
    [0,14,36,66,105].map((budget,tier)=>Object.fromEntries(roles.map((role,k)=>[role,
      Array.from({length:tier ? 4 : 2},(_,i)=>found(w,{...evolved(library[k],budget ? budget*(.75+.5*rng()) : 4*i,rng)}))])))
  for(let i=0;i<n;i++) {
    const {cx,cy}=corner(w,i)
    if(Math.hypot(cx+.5,cy+.5)*CHUNK>radius-5) continue
    const biome=w.water[i]=atlas.chunk(cx,cy).biome
    w.land.push(i)
    w.life[i]=[]
    w.lit[i]=+!!atlas.pools(cx,cy).length
    w.larder[i]=food*pellets[biome]*(.55+.45*rng())
  }
  for(const i of w.land) {
    const biome=w.water[i],{cx,cy}=corner(w,i)
    let count=crowd[biome]*.36*(.4+1.2*rng())
    for(count+=rng();count>=1;count--) {
      const x=(cx+rng())*CHUNK,y=(cy+rng())*CHUNK
      const far=Math.hypot(x,y)
      if(far>radius-3 || far<7) continue
      const roll=rng(),mix=evolving ? [.8,.14] : mixture[biome]
      let role=roll<mix[0] ? 'graze' : roll<mix[0]+mix[1] ? 'bask' : 'hunt'
      if(role==='bask' && !w.lit[i] && rng()<.7) role='graze'
      if(role==='hunt' && far<24) role='graze'
      settle(w,native(w,role,x,y),x,y)
    }
  }
  w.census=survey(w)
  return w
}
function native(w,role,x,y) {
  if(w.rules.evolving) {
    // Newcomers descend from whoever is still alive.
    let kin=null,n=0
    for(const r of w.sleepers) if(r.design.role===role && w.rng()<1/++n) kin=r.design
    return kin??w.stock[0][role][0]
  }
  const level=w.atlas.danger(x,y)*4.4+(w.rng()-.5)*1.3-.55
  const list=w.stock[clamp(Math.round(level),0,4)][role]
  return list[Math.floor(w.rng()*list.length)]
}
export function settle(w,design,x,y,extra) {
  const i=at(w,x,y)
  const r={id:++w.serial,design,x,y,ox:x,oy:y,hx:x,hy:y,energy:52+38*w.rng(),origin:'native',seen:w.tide,
    gen:1,born:w.tide,by:0,kids:0,...extra}
  r.i=i
  r.n=w.sleepers.push(r)-1
  w.life[i].push(r)
  return r
}
function remove(w,r) {
  const last=w.sleepers.pop()
  if(last!==r) {w.sleepers[r.n]=last;last.n=r.n}
  const list=w.life[r.i]
  list[list.indexOf(r)]=list.at(-1)
  list.pop()
}

export function tally(w) {
  const sum={graze:0,bask:0,hunt:0,kin:0,all:0}
  for(const list of [w.sleepers,w.animals]) for(const o of list) {
    sum[o.design.role]++
    sum.all++
    if(o.kin) sum.kin++
  }
  return sum
}

// --- the border between the two simulations ---
export function wake(w,r) {
  remove(w,r)
  const o=spawn(w,r.design,r.x,r.y,w.rng()*TAU,r.kin ? 'kin' : r.origin)
  w.serial--
  Object.assign(o,{id:r.id,energy:r.energy,kin:!!r.kin,line:r.line??0,hx:r.hx,hy:r.hy,
    gen:r.gen,born:r.born,by:r.by,kids:r.kids})
  if(r.q) o.q.set(r.q)
  if(r.lost) {
    for(const n of r.lost) o.body.parts[n].hp=0
    rebuild(o)
  }
  return o
}
function rest(w,o) {
  // Lost cells stay lost, also out of sight. A plant has time to regrow.
  const lost=o.body.plant ? [] : o.body.parts.filter(p=>!p.hp).map(p=>p.index)
  // Keep what a swimmer learned nearby. An untouched brain is its species'.
  const r=settle(w,o.design,o.x,o.y,{id:o.id,energy:o.energy,origin:o.origin,kin:o.kin,line:o.line,
    hx:o.hx??o.x,hy:o.hy??o.y,gen:o.gen??1,born:o.born??w.tide,by:o.by??0,kids:o.kids??0,
    q:o.learned || o.kin ? Float32Array.from(o.q) : null,lost:lost.length ? lost : null})
  w.serial--
  return r
}
// The same crumbs lie in the same places every time a chunk comes into view.
export function crumb(w,i,k) {
  const {cx,cy}=corner(w,i)
  const x=(cx+hash(w.seed^29,i,k)/4294967296)*CHUNK,y=(cy+hash(w.seed^31,i,k)/4294967296)*CHUNK
  return w.atlas.solid(x,y,.5) ? null : {x,y,rich:w.water[i]>2}
}
function sprout(w,i) {
  const {cx,cy}=corner(w,i)
  for(let k=0;k<6;k++) {
    const x=(cx+w.rng())*CHUNK,y=(cy+w.rng())*CHUNK
    if(w.atlas.solid(x,y,.5)) continue
    w.food.push({x,y,rich:w.water[i]>2,at:w.time})
    return true
  }
}
function open(w,i) {
  const {cx,cy}=corner(w,i)
  w.awake.add(i)
  w.suns.push(...w.atlas.pools(cx,cy).map(z=>({...z,full:z.r,i})))
  for(let n=Math.floor(w.larder[i]),k=0;n>0 && k<40;k++) {
    const f=crumb(w,i,k)
    if(f) {w.food.push(f);n--}
  }
  for(const r of [...w.life[i]]) wake(w,r)
}
// Keep the water around every eye awake. An eye is a player, or the camera
// of somebody who watches.
export function follow(w,eyes) {
  count(w)
  for(const i of w.awake) if(eyes.every(p=>reach(w,i,p)>(p.wake??WAKE)+SLEEP-WAKE)) w.awake.delete(i)
  const {half,span}=w.atlas
  for(const p of eyes) {
    const far=p.wake??WAKE,c=Math.ceil(far/CHUNK),x=Math.floor(p.x/CHUNK)+half,y=Math.floor(p.y/CHUNK)+half
    for(let b=Math.max(0,y-c);b<=Math.min(span-1,y+c);b++) for(let a=Math.max(0,x-c);a<=Math.min(span-1,x+c);a++) {
      const i=b*span+a
      if(w.life[i] && !w.awake.has(i) && reach(w,i,p)<far) open(w,i)
    }
  }
  w.suns=w.suns.filter(z=>w.awake.has(z.i))
  w.food=w.food.filter(f=>w.awake.has(at(w,f.x,f.y)))
  w.animals=w.animals.filter(o=>{
    const i=at(w,o.x,o.y)
    if(o===w.player || o.owner || w.awake.has(i)) return true
    if(w.life[i]) rest(w,o)
    return false
  })
  w.rocks=[...w.awake].flatMap(i=>{const {cx,cy}=corner(w,i);return w.atlas.rocks(cx,cy)})
}
// What a swimmer has seen of the map so far.
export function explore(w,p) {
  const {half,span}=w.atlas,x=Math.floor(p.x/CHUNK)+half,y=Math.floor(p.y/CHUNK)+half
  for(let b=Math.max(0,y-2);b<=Math.min(span-1,y+2);b++) for(let a=Math.max(0,x-2);a<=Math.min(span-1,x+2);a++) {
    const i=b*span+a
    if(w.water[i]<5 && reach(w,i,p)<27) w.seen[i]=1
  }
}
// Pellets near the player are real objects. Their number becomes the
// larder of the chunk again once the player has moved on.
function count(w) {
  for(const i of w.awake) w.larder[i]=0
  for(const f of w.food) {
    const i=at(w,f.x,f.y)
    if(w.life[i]) w.larder[i]++
  }
}

// --- life beyond the screen ---
const around=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]
function appeal(w,i,role) {
  const list=w.life[i]
  if(!list) return -1
  const room=1-list.length/(crowd[w.water[i]]+2)
  if(role==='graze') return w.larder[i]/6+.4*room
  if(role==='bask') return 1.4*w.lit[i]+.6*room
  let prey=0
  for(const o of list) prey+=o.design.role==='hunt' ? -.25 : .4
  return prey
}
function visit(w,r) {
  const dt=Math.min(6,w.tide-r.seen)
  r.seen=w.tide
  r.ox=r.x;r.oy=r.y
  const t=traits(r.design),role=r.design.role,i=r.i,list=w.life[i]
  const chance=rate=>w.rng()<1-Math.exp(-rate*dt)
  r.energy-=dt*t.upkeep
  let content=false
  if(t.meal>2 && role!=='hunt' && r.energy<90) {
    const met=t.speed*.5*(2*t.radius+1)/CHUNK**2*w.larder[i]
    if(w.larder[i]>=1 && chance(Math.min(1.6,met))) {
      w.larder[i]--
      r.energy+=t.meal*(w.water[i]>2 ? 1.7 : 1)
    }
    content=w.larder[i]>=2.5
  }
  if(t.light && w.lit[i]) {
    let guests=0
    for(const o of list) guests+=o.design.role==='bask'
    r.energy+=dt*t.light*(role==='bask' ? .85 : .1)/(1+(w.rules.evolving ? .12 : .3)*Math.max(0,guests-1))
    if(role==='bask') content=true
  }
  if(role==='hunt') {
    let prey=null,n=0
    for(const o of list) if(o!==r && o.design.role!=='hunt' && !(r.kin && o.kin) && w.rng()<1/++n) prey=o
    content=n>0
    if(prey && r.energy<80) {
      const q=traits(prey.design),{evolving}=w.rules
      const strength=t.bite/40/q.tough
      // Where everything evolves, prey can outgrow or outrun its hunters,
      // leaves grow back, and tiny prey is a tiny meal.
      const odds=evolving ? Math.min(1.4,strength**1.6*Math.min(1,1.2*Math.sqrt(t.mass/q.mass))*
        clamp(t.speed/Math.max(1,q.speed),.4,1.3)*(prey.design.role==='bask' ? .6 : 1)) : clamp(strength,.5,1.4)
      if(chance(.052*n*odds)) {
        r.energy+=evolving ? Math.min(90,24+22*Math.sqrt(q.mass)) : 62
        remove(w,prey)
        w.deaths++
      }
    }
  }
  r.energy=Math.min(100,r.energy)
  if(r.energy<=0) {
    remove(w,r)
    w.deaths++
    w.larder[i]=Math.min(w.rules.food*pellets[w.water[i]]+2,w.larder[i]+1)
    return
  }
  // Abundant kinds are easy to find for whoever eats them. Rare ones get
  // room to recover, so no single body takes over the ocean.
  // Each role competes with its own kind: food, light and prey run out
  // separately.
  let peers=0
  for(const o of list) peers+=o.design.role===role
  const share=role==='graze' ? list.length/crowd[w.water[i]] : peers/(w.rules.evolving ? role==='hunt' ? 1.7 : 4 : 2.6)
  const room=(1-share)/(1+((w.common?.get(r.design)??0)/70)**2)
  if(r.energy>84 && room>0 && w.sleepers.length<LIMIT && chance((role==='hunt' ? .045 : role==='bask' ? .16 : .13)*room)) {
    r.energy*=.5
    const design=offspring(w,r)
    settle(w,design,r.x,r.y,{energy:r.energy,origin:r.origin,kin:r.kin,line:r.line,q:design===r.design ? r.q : null,
      hx:.7*r.hx+.3*r.x,hy:.7*r.hy+.3*r.y,...child(w,r)})
  }
  let heading=w.rng()*TAU,pace=.16
  if(Math.hypot(r.hx-r.x,r.hy-r.y)>70) {
    // Swimmers roam, but every family keeps to its own stretch of water.
    heading=Math.atan2(r.hy-r.y,r.hx-r.x)
    pace=.4
  } else if(!content) {
    const {cx,cy}=corner(w,i)
    let best=appeal(w,i,role)
    for(let k=0;k<3;k++) {
      const [a,b]=around[Math.floor(w.rng()*8)]
      const score=appeal(w,at(w,(cx+a+.5)*CHUNK,(cy+b+.5)*CHUNK),role)
      if(score<=best) continue
      best=score
      heading=Math.atan2((cy+b+.5)*CHUNK-r.y,(cx+a+.5)*CHUNK-r.x)
    }
    pace=.55
  }
  const x=r.x+Math.cos(heading)*t.speed*pace*dt,y=r.y+Math.sin(heading)*t.speed*pace*dt
  const next=at(w,x,y)
  if(!w.life[next]) return
  r.x=x;r.y=y
  if(next===i) return
  list[list.indexOf(r)]=list.at(-1)
  list.pop()
  r.i=next
  w.life[next].push(r)
  if(w.awake.has(next)) wake(w,r)
}
// Wild young sometimes differ. Whatever survives here gets to breed again,
// so distant waters keep evolving while nobody is watching. The player's
// own relatives stay true to the body they were given.
export function offspring(w,r) {
  const {evolving,mutation}=w.rules,d=r.design
  if(r.kin || w.rng()>mutation) return d
  const next=evolving ? mutated(d,1+Math.floor(2*w.rng()),w.rng) : evolved(d,3+Math.floor(6*w.rng()),w.rng)
  if(next===d) return d
  if(next.role!==d.role) next.brain=w.minds[next.role]
  return descend(w,d,next)
}
export function child(w,mother) {
  mother.kids=(mother.kids??0)+1
  w.births++
  return {gen:(mother.gen??1)+1,born:w.tide,by:mother.id,kids:0}
}

// This clock runs on its own. The map can keep the ocean alive while the
// swimmers around the player are paused.
export function background(w) {
  const beat=++w.beat
  w.tide=beat*DT
  const visits=Math.ceil(w.sleepers.length/STRIDE)
  for(let k=0;k<visits && w.sleepers.length;k++) {
    if(--w.cursor<0 || w.cursor>=w.sleepers.length) w.cursor=w.sleepers.length-1
    visit(w,w.sleepers[w.cursor])
  }
  const plots=Math.ceil(w.land.length/60)
  for(let k=0;k<plots;k++) {
    w.plot=(w.plot+1)%w.land.length
    const i=w.land[w.plot],biome=w.water[i],cap=w.rules.food*pellets[biome]
    if(w.larder[i]>=cap) continue
    const grown=2*w.rules.food*growth[biome]*(1.15-w.larder[i]/cap)
    if(!w.awake.has(i)) w.larder[i]=Math.min(cap,w.larder[i]+grown)
    else if(w.rng()<grown && sprout(w,i)) w.larder[i]++
  }
  if(beat%30===0) count(w)
  // A tide of newcomers keeps a role from vanishing for good.
  if(beat%150===0) {
    const now=survey(w)
    for(const role of roles) if(now[role]<.45*w.census[role]) for(let k=0;k<Math.max(2,w.land.length/360);k++) {
      const i=w.land[Math.floor(w.rng()*w.land.length)],{cx,cy}=corner(w,i)
      if(w.awake.has(i)) continue
      const x=(cx+w.rng())*CHUNK,y=(cy+w.rng())*CHUNK
      settle(w,native(w,role,x,y),x,y)
    }
  }
}

// Where a record is on its way between two visits.
// A guest in a voice channel gets records at a pace of the host's choosing,
// and glides between those by the clock on the wall.
export function place(w,r) {
  if(r.body) return r
  const k=Math.max(0,Math.min(1,w.glide===undefined ? (w.tide-r.seen)/(STRIDE*DT) : (w.glide-r.seen)/r.span))
  return {x:r.ox+(r.x-r.ox)*k,y:r.oy+(r.y-r.oy)*k}
}
