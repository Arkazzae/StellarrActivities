import { M, foliage } from './materials.js'
import { CHUNK, SCALE } from './world.js'
import { rotate } from './rigid.js'

// Fire lives on a grid of half-metre bricks. A brick holds the fuel of up to
// 64 cells, so one record burns what used to be 64 separate flames. Heat
// climbs, creeps sideways and radiates across small gaps. Burnt timber turns
// to char, loses its strength and finally gives way under its load.
export const BRICK = 4, burnCapacity = 2600
const WARM_LIMIT = 9000, SLOTS = 9, RATE = 10, H = 1/RATE
// Heat moves on with every second look at a brick. Its cells burn away with
// every third, so a wall and the blocks behind it are rebuilt less often.
const GLOW = 2, EAT = 3
const DAMP = 12*RATE*SLOTS, INERT = 4*RATE*SLOTS

// Seconds that a solid brick of each fuel keeps burning.
export const fuel = new Float32Array(256)
for (const id of [M.Leaf,M.Pine,M.Grass,M.Moss,...foliage]) fuel[id]=3.4
for (const id of [M.Red,M.RedDark,M.RedLight,M.Cream,M.White]) fuel[id]=9
for (const id of [M.Teal,M.TealDark,M.TealLight,M.Plank]) fuel[id]=10
fuel[M.Wood]=12
for (const id of [M.Birch,M.Bark]) fuel[id]=13
fuel[M.Timber]=17
fuel[M.Ember]=8
// What stays behind as char: posts and beams, but no cladding or leaves.
const residue = new Float32Array(256)
for (const id of [M.Timber,M.Bark,M.Birch]) residue[id]=.42
residue[M.Wood]=.2

function mix(key) {
  const x = Math.imul(key ^ (key >>> 16),0x45d9f3b)
  return (x ^ (x >>> 16)) >>> 0
}
const chance = key => mix(key)/4294967296

// Heat per second that a brick in full flame gives to the ones around it.
const reach = [[0,1,0,1.5],[0,2,0,.5],[0,-1,0,.14]]
for (const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]) reach.push([x,0,z,.44],[x,1,z,.56])

export class Fire {
  // Every brick that is hot, and the subset that is in flames.
  bricks = new Map()
  burning = new Map()
  batches = Array.from({length:SLOTS},()=>new Map())
  damp = new Map()
  inert = new Map()
  carried = []
  tick = 0
  elapsed = 0

  constructor(world) {
    this.world = world
    world.fire = this
    this.columns = world.width/BRICK
    this.rows = world.depth/BRICK
    this.layer = this.columns*this.rows
    this.cellar = Math.ceil((world.earth?.depth ?? 0)/BRICK)
    this.top = world.data.length/world.plane/BRICK
  }

  get size() { return this.burning.size }
  get cells() { return [...this.burning.values()] }

  reset() {
    this.bricks.clear()
    this.burning.clear()
    for (const batch of this.batches) batch.clear()
    this.damp.clear()
    this.inert.clear()
    this.carried.length = 0
    this.elapsed = this.tick = 0
  }

  key(a,b,c) { return a+this.columns*c+this.layer*(b+this.cellar) }

  // Visit the solid cells of a brick as (x,y,z,id,index).
  visit(a,b,c,fn) {
    const {world:w}=this, {data}=w
    for (let y=b*BRICK; y<(b+1)*BRICK; y++) for (let z=c*BRICK; z<(c+1)*BRICK; z++) {
      if (y<0) {
        for (let x=a*BRICK; x<(a+1)*BRICK; x++) {
          const id=w.earth?.get(x,y,z)
          if (id) fn(x,y,z,id,-1)
        }
        continue
      }
      let i=w.index(a*BRICK,y,z)
      for (let x=a*BRICK; x<(a+1)*BRICK; x++,i++) if (data[i]) fn(x,y,z,data[i],i)
    }
  }

  // Look a brick up or measure its fuel. Stone, glass and buried timber are
  // remembered for a few seconds instead of being measured again.
  brick(a,b,c) {
    if (a<0 || c<0 || a>=this.columns || c>=this.rows || b<-this.cellar || b>=this.top) return null
    const key=this.key(a,b,c)
    let brick=this.bricks.get(key)
    if (brick) return brick
    if (this.inert.get(key)>this.tick || this.damp.get(key)>this.tick || this.bricks.size>=WARM_LIMIT) return null
    let seconds=0, n=0, sx=0, sy=0, sz=0, open=false, at=null
    const {world:w}=this
    this.visit(a,b,c,(x,y,z,id)=>{
      if (!fuel[id]) return
      at??=[x,y,z]
      n++
      seconds+=fuel[id]
      sx+=x; sy+=y; sz+=z
      open||=!w.get(x,y+1,z) || !w.get(x-1,y,z) || !w.get(x+1,y,z) || !w.get(x,y,z-1) || !w.get(x,y,z+1) ||
        ((y>0 || w.earth) && !w.get(x,y-1,z))
    })
    if (!n || !open) {
      this.inert.set(key,this.tick+INERT)
      return null
    }
    brick={key,a,b,c,at,x:(sx/n+.5)/SCALE,y:(sy/n+.5)/SCALE,z:(sz/n+.5)/SCALE,
      heat:0,age:0,power:0,stage:0,cells:n,burning:false,
      life:seconds/n*(.55+.45*Math.min(1,n/28))*(.8+.4*chance(key))}
    this.bricks.set(key,brick)
    this.batches[this.slot(brick)].set(key,brick)
    return brick
  }

  // Bricks of one mesh chunk advance together, so a burning wall rebuilds
  // its geometry a few times in all instead of on every frame.
  slot({a,b,c}) { return mix((a>>3)+(c>>3)*257+(b+this.cellar>>3)*65537)%SLOTS }

  drop(brick) {
    this.bricks.delete(brick.key)
    this.burning.delete(brick.key)
    this.batches[this.slot(brick)].delete(brick.key)
  }

  light(brick) {
    if (!brick || brick.burning || this.burning.size>=burnCapacity) return false
    brick.burning=true
    brick.heat=1
    this.burning.set(brick.key,brick)
    return true
  }

  // Somebody may knock down a wall while it burns.
  stands(brick) {
    if (fuel[this.world.get(...brick.at)]) return true
    let at=null
    this.visit(brick.a,brick.b,brick.c,(x,y,z,id)=>{ if (fuel[id]) at??=[x,y,z] })
    if (at) brick.at=at
    return !!at
  }

  add(x,y,z,id) {
    if (!fuel[id]) return false
    return this.light(this.brick(x>>2,y>>2,z>>2))
  }

  ignite(hit) {
    if (!hit || hit.body) return false
    const n=hit.normal ?? [0,0,0]
    const [x,y,z]=hit.point.map((v,k)=>Math.floor(v*SCALE-.01*n[k]))
    const id=this.world.get(x,y,z)
    if (!id) return false
    const own=this.bricks.get(this.key(x>>2,y>>2,z>>2))
    if (own?.burning) return false
    if (this.add(x,y,z,id)) return true
    // A hit on trim may catch the adjacent siding. Never reach through a
    // wall to start a fire on its hidden side.
    for (let distance=1; distance<=4; distance++) {
      for (let a=-2; a<=2; a++) for (let b=-2; b<=2; b++) for (let c=-2; c<=2; c++) {
        if (a*a+b*b+c*c!==distance || a*n[0]+b*n[1]+c*n[2]<0) continue
        if (this.add(x+a,y+b,z+c,this.world.get(x+a,y+b,z+c))) return true
      }
    }
    return false
  }

  extinguish([x,y,z],radius) {
    let count=0
    const size=BRICK/SCALE, near=radius+.3
    const wet=[]
    for (let b=Math.floor((y-near)/size); b<=Math.floor((y+near)/size); b++)
      for (let c=Math.floor((z-near)/size); c<=Math.floor((z+near)/size); c++)
        for (let a=Math.floor((x-near)/size); a<=Math.floor((x+near)/size); a++) {
          const key=this.key(a,b,c), brick=this.bricks.get(key)
          if (!brick || (brick.x-x)**2+(brick.y-y)**2+(brick.z-z)**2>near*near) continue
          this.damp.set(key,this.tick+DAMP)
          if (brick.burning) { count++; wet.push(brick) }
          this.drop(brick)
        }
    if (wet.length) this.cool(wet)
    for (let k=this.carried.length-1; k>=0; k--) {
      const c=this.carried[k]
      if ((c.x-x)**2+(c.y-y)**2+(c.z-z)**2>near*near) continue
      this.carried.splice(k,1)
      count++
    }
    return count
  }

  // Glowing cells go dark when their fire is out.
  cool(bricks) {
    const cells=[]
    for (const {a,b,c} of bricks) this.visit(a,b,c,(x,y,z,id)=>{ if (id===M.Ember) cells.push([x,y,z]) })
    this.world.scorch(cells,M.Char)
  }

  // A burning section takes its flames along when it breaks off.
  carry(nodes) {
    if (!this.burning.size) return
    const {width,plane}=this.world
    for (const node of nodes) {
      if (this.carried.length>=40) return
      const lit=new Set()
      for (const i of node.cells) {
        const x=i%width, y=Math.floor(i/plane), z=Math.floor(i%plane/width)
        const brick=this.burning.get(this.key(x>>2,y>>2,z>>2))
        if (brick) lit.add(brick)
      }
      if (lit.size<2) continue
      let power=0
      for (const brick of lit) { power+=brick.power; this.drop(brick) }
      this.carried.push({node,power:Math.min(1,.3+power/lit.size),age:0,life:7+6*chance(node.id),x:0,y:0,z:0,key:node.id})
    }
  }

  heat(a,b,c,amount) {
    const brick=this.brick(a,b,c)
    if (!brick || brick.burning) return
    brick.heat+=amount
    if (brick.heat>=1) this.light(brick)
  }

  spread(brick) {
    const {a,b,c,key,power}=brick
    for (const [x,y,z,rate] of reach) this.heat(a+x,b+y,c+z,rate*power*H*GLOW)
    // Radiation reaches over a street corner or up to the next balcony.
    const r=mix(key+this.tick*31), far=[r%7-3,(r>>>5)%5-1,(r>>>10)%7-3]
    this.heat(a+far[0],b+far[1],c+far[2],.17*GLOW*power)
  }

  // Four visible stages: scorched, glowing, eaten through, gone.
  consume(brick,cut,paint) {
    const {a,b,c,key,stage}=brick
    this.visit(a,b,c,(x,y,z,id,i)=>{
      if (!fuel[id]) return
      const roll=chance(x*92821+y*68917+z*28657+key)
      const keep=residue[brick.id ?? id]
      if (stage===1) {
        if (id!==M.Ember && roll<.55) paint.push([x,y,z])
      } else if (stage===2) {
        if (keep || roll>.3) { if (id!==M.Ember) paint.push([x,y,z]) }
        else cut.push([x,y,z,i])
      } else if (stage===3) {
        if (roll<.5-.45*keep) cut.push([x,y,z,i])
      } else if (chance(x*7919+y*104729+z*1299709+key)>keep) cut.push([x,y,z,i])
    })
  }

  update() {
    const batch=this.batches[++this.tick%SLOTS]
    if (this.tick%(SLOTS*RATE)===0) {
      for (const map of [this.damp,this.inert]) for (const [key,end] of map) if (end<=this.tick) map.delete(key)
    }
    if (!batch.size) return
    const cut=[], paint=[], out=[], marks=[.16,.4,.7,1]
    const turn=Math.floor(this.tick/SLOTS)+this.tick%SLOTS, eat=turn%EAT===0, glow=turn%GLOW===0
    for (const brick of [...batch.values()]) {
      if (!brick.burning) {
        brick.heat-=.05*H
        if (brick.heat<=0) this.drop(brick)
        continue
      }
      if (!this.stands(brick)) { this.drop(brick); continue }
      brick.age+=H
      const t=brick.age/brick.life
      brick.power=Math.min(1,.15+brick.age*.9)*Math.max(.18,Math.min(1,.18+(1-t)*2.7))*Math.min(1,.35+brick.cells/30)
      if (eat && t>=marks[brick.stage]) {
        if (!brick.stage) this.identify(brick)
        brick.stage++
        this.consume(brick,cut,paint)
        if (brick.stage===4) { out.push(brick); this.drop(brick); continue }
      }
      if (glow && brick.age>.45) this.spread(brick)
    }
    if (paint.length) this.world.scorch(paint,M.Ember)
    if (cut.length) this.clear(cut)
    if (out.length) this.cool(out)
  }

  // The main fuel decides how much char is left standing.
  identify(brick) {
    let most=0
    const count=new Map()
    this.visit(brick.a,brick.b,brick.c,(x,y,z,id)=>{
      if (!fuel[id] || id===M.Ember) return
      const n=(count.get(id) ?? 0)+1
      count.set(id,n)
      if (n>most) { most=n; brick.id=id }
    })
  }

  clear(cut) {
    const {world:w}=this, cells=[]
    for (const [x,y,z,i] of cut) {
      if (i<0) { w.set(x,y,z,0); continue }
      cells.push(i)
    }
    w.cut(cells,true)
    // A little of it comes down as cinders.
    for (const [x,y,z,i] of cut) if (i>=0 && chance(i+this.tick)<.1) w.rubble.add(x,y,z,M.Char,90)
    this.onBurn?.(cut.length)
  }

  // Flames that ride on loose pieces. Once the piece lies still they can
  // set the ground around it on fire.
  ride() {
    const {world:w}=this
    for (let k=this.carried.length-1; k>=0; k--) {
      const c=this.carried[k], body=c.node.body
      c.age+=1/30
      if (c.age>=c.life || !body || body.gone) { this.carried.splice(k,1); continue }
      const p=rotate(body.q,[c.node.x/SCALE-body.ox/SCALE,c.node.y/SCALE-body.oy/SCALE,c.node.z/SCALE-body.oz/SCALE])
      c.x=body.x+p[0]; c.y=body.y+p[1]; c.z=body.z+p[2]
      if (!body.asleep || (this.tick+c.key*3)%60>2) continue
      const r=mix(c.key+this.tick), a=Math.floor(c.x*2)+r%3-1, d=Math.floor(c.z*2)+(r>>>4)%3-1
      this.heat(a,Math.floor(c.y*2)+(r>>>8)%3-1,d,.6*c.power)
    }
  }

  step(dt) {
    if (!this.bricks.size && !this.carried.length && !this.damp.size) return
    this.elapsed+=dt*SLOTS*RATE
    while (this.elapsed>=1-1e-9) {
      this.elapsed--
      this.update()
      if (this.carried.length && this.tick%3===0) this.ride()
    }
  }
}
