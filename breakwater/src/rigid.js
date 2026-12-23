import { World as PhysicsWorld, boxShape, compound } from 'zorzajs/physics'
import { M, density, foliage, paintedMetal } from './materials.js'
import { Lattice } from './lattice.js'

// Debris and stresses advance on every second tick of the 90 Hz game clock.
export const STEP = 1/45
export const MAX_BODIES = 240
// The standing city collides on a grid of quarter metres, 4 m at a time.
const SCALE = 8, BRICK = 32, FINE = 2, SPAN = BRICK/FINE, GRAVITY = 10
const STATIC = 1, DEBRIS = 2, CAR = 4
const MAX_COLLIDERS = 24000
// A blow is spread over this long before it is compared with the strength
// of a joint. Resting weight passes the same filter unchanged.
const CONTACT = .045, BLEND = STEP/CONTACT
// A piece this slow for this long becomes part of the scenery.
const CALM = .2, REST = .3, RUSH = .6

const steel = new Set([M.Iron,M.Steel,M.Tin,M.Roof,...paintedMetal])
const timber = new Set([M.Wood,M.Plank,M.Timber,M.Birch,M.Bark])
const soft = new Uint8Array(256)
for (const id of [M.Leaf,M.Pine,M.Grass,M.Moss,...foliage]) soft[id]=1

// Largest-first cuboids of a small grid. `cells` is consumed.
const grid = new Uint8Array(26**3)
function greedy(cells,w,h,d,emit) {
  const layer=w*d
  for (let y=0,i=0; y<h; y++) for (let z=0; z<d; z++) for (let x=0; x<w; x++,i++) {
    if (!cells[i]) continue
    let a=1, c=1, b=1
    while (x+a<w && cells[i+a]) a++
    deep:for (; z+c<d; c++) for (let u=0; u<a; u++) if (!cells[i+u+c*w]) break deep
    high:for (; y+b<h; b++) for (let v=0; v<c; v++) for (let u=0; u<a; u++) {
      if (!cells[i+u+v*w+b*layer]) break high
    }
    for (let t=0; t<b; t++) for (let v=0; v<c; v++) cells.fill(0,i+v*w+t*layer,i+v*w+t*layer+a)
    emit(x,y,z,a,b,c)
  }
}

const shapes = new Map()
function shape(w,h,d,gap) {
  const key=(w | h<<8 | d<<16)*2+Number(gap>0)
  let s=shapes.get(key)
  if (!s) shapes.set(key,s=boxShape((w-gap)/SCALE,(h-gap)/SCALE,(d-gap)/SCALE))
  return s
}

// Keep the few cuboids that make up most of a block. Window bars and
// ornaments stay visible but do not each get a contact of their own.
function colliders(node,world) {
  const {width,plane}=world, {cells,ids}=node
  let x0=1e9,y0=1e9,z0=1e9,x1=0,y1=0,z1=0
  for (const i of cells) {
    const x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
    x0=Math.min(x0,x); y0=Math.min(y0,y); z0=Math.min(z0,z)
    x1=Math.max(x1,x); y1=Math.max(y1,y); z1=Math.max(z1,z)
  }
  const w=x1-x0+1, h=y1-y0+1, d=z1-z0+1, buffer=w*h*d>grid.length ? new Uint8Array(w*h*d) : grid
  buffer.fill(0,0,w*h*d)
  let hard=0
  for (let k=0; k<cells.length; k++) if (!soft[ids[k]]) hard++
  for (let k=0; k<cells.length; k++) {
    if (soft[ids[k]] && hard) continue
    const i=cells[k], x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
    buffer[x-x0+w*(z-z0+d*(y-y0))]=1
  }
  const out=[]
  greedy(buffer,w,h,d,(x,y,z,a,b,c)=>out.push({x:x+x0,y:y+y0,z:z+z0,w:a,h:b,d:c,n:a*b*c}))
  out.sort((a,b)=>b.n-a.n)
  const total=hard || cells.length
  let kept=0, count=0
  while (count<out.length && count<3 && (count<1 || kept<.8*total)) kept+=out[count++].n
  out.length=count
  // Spread the whole mass over the cuboids that were kept.
  for (const b of out) b.density=node.mass/kept*SCALE**3
  return out
}

// A piece of the city that has come loose. It keeps its blocks and their
// joints, so it can still break again when it lands.
export class Debris {
  vx=0; vy=0; vz=0; wx=0; wy=0; wz=0
  q=[0,0,0,1]
  pq=[0,0,0,1]
  age=0; idle=0; asleep=false; grip=false; phys=null; revision=0
  pressed=new Set()
  feet=[]
  calm=0; peak=0; still=0; knock=0
  constructor(id,nodes) { this.id=id; this.nodes=nodes }
  get count() { return this.nodes.reduce((n,node)=>n+node.cells.length,0) }
}

export function rotate([x,y,z,w],[a,b,c]) {
  const u=2*(y*c-z*b), v=2*(z*a-x*c), t=2*(x*b-y*a)
  return [a+w*u+y*t-z*v, b+w*v+z*u-x*t, c+w*t+x*v-y*u]
}
export const unrotate=([x,y,z,w],v)=>rotate([-x,-y,-z,w],v)

export class DebrisSpace {
  bodies=[]
  bricks=new Map()
  worn=new Set()
  grown=new Set()
  cars=[]
  serial=0
  ticks=0
  ghosts=new Map()

  constructor(world) {
    this.world=world
    this.fine=new Lattice(world.width,world.data.length/world.plane,world.depth,6)
    this.columns=Math.ceil(world.width/BRICK)
    this.rows=Math.ceil(world.depth/BRICK)
    this.physics=new PhysicsWorld({
      gravity:[0,-GRAVITY,0], timestep:STEP, substeps:3, collisionSubsteps:1,
      maxBodies:4096, maxColliders:MAX_COLLIDERS, maxJoints:1, maxWaters:0, maxEvents:16384,
      persistEvents:true, maxAngularSpeed:12, maxLinearSpeed:34, maxPushVelocity:.8,
      sleepThreshold:.16, timeToSleep:.3, sleepDamping:.6, relaxBudget:512, aabbMargin:.12,
    })
  }

  // Bodies are made of whole blocks. World positions of the cells do not
  // change at the moment of a break, only the frame that carries them.
  spawn(nodes,parent=null) {
    const b=new Debris(this.serial++,nodes)
    let mass=0,x=0,y=0,z=0
    for (const n of nodes) {
      mass+=n.mass; x+=n.x*n.mass; y+=n.y*n.mass; z+=n.z*n.mass
      n.body=b
      n.fx=n.fy=n.fz=0
      n.gx=n.gy=n.gz=0
    }
    b.mass=mass
    b.ox=x/mass; b.oy=y/mass; b.oz=z/mass
    if (parent) {
      const arm=rotate(parent.q,[(b.ox-parent.ox)/SCALE,(b.oy-parent.oy)/SCALE,(b.oz-parent.oz)/SCALE])
      b.x=parent.x+arm[0]; b.y=parent.y+arm[1]; b.z=parent.z+arm[2]
      b.q=parent.q.slice()
      b.wx=parent.wx; b.wy=parent.wy; b.wz=parent.wz
      b.vx=parent.vx+b.wy*arm[2]-b.wz*arm[1]
      b.vy=parent.vy+b.wz*arm[0]-b.wx*arm[2]
      b.vz=parent.vz+b.wx*arm[1]-b.wy*arm[0]
    } else {
      b.x=b.ox/SCALE; b.y=b.oy/SCALE; b.z=b.oz/SCALE
    }
    b.px=b.x; b.py=b.y; b.pz=b.z
    b.pq=b.q.slice()
    this.bodies.push(b)
    return b
  }

  // A shard of a block that was pushed into the ground starts on top of it.
  // The solver would only squeeze it out slowly and might fall asleep first.
  raise(b) {
    const {world:w}=this
    let lift=0
    for (const n of b.nodes) for (const box of n.boxes??=colliders(n,w)) for (let k=0; k<8; k++) {
      const p=rotate(b.q,[box.x+(k&1 ? box.w-.5 : .5)-b.ox,box.y+(k&2 ? box.h-.5 : .5)-b.oy,box.z+(k&4 ? box.d-.5 : .5)-b.oz])
      const x=Math.floor(b.x*SCALE+p[0]), y=b.y*SCALE+p[1], z=Math.floor(b.z*SCALE+p[2])
      let up=Math.floor(y)
      while (up<y+8 && (w.get(x,up,z) || up<0 && !w.earth)) up++
      if (up>y) lift=Math.max(lift,up+.5-y)
    }
    b.y+=lift/SCALE
  }

  // Trees swing on their stump and need no solver body.
  embody(b) {
    const children=[]
    for (const n of b.nodes) this.children(b,n,children)
    b.phys=this.physics.createBody(b.asleep ? {
      type:'static', position:[b.x,b.y,b.z], quaternion:b.q, shape:compound(children),
      category:DEBRIS, mask:DEBRIS,
    } : {
      position:[b.x,b.y,b.z], quaternion:b.q, shape:compound(children),
      velocity:[b.vx,b.vy,b.vz], angularVelocity:[b.wx,b.wy,b.wz],
      angularDamping:.12, linearDamping:.01, category:DEBRIS, mask:STATIC|DEBRIS|CAR,
    })
    b.phys.userData=b
  }

  // The solver puts a pile to sleep only as a whole, so one rocking plank
  // would keep hundreds of pieces awake. Settle them one at a time from the
  // bottom up instead. A settled piece is static and hands its weight to the
  // floor through the feet it stood on.
  freeze(b) {
    b.asleep=true
    b.vx=b.vy=b.vz=b.wx=b.wy=b.wz=0
    b.pvx=b.pvy=b.pvz=0
    for (const n of b.pressed) n.gx=n.gy=n.gz=n.fx=n.fy=n.fz=0
    b.pressed.clear()
    b.knock=b.still=0
    let total=0
    for (const f of b.feet) if (!f.body || f.body.asleep) total+=f.up
    b.stands=b.feet.map(f=>({body:f.body,cell:f.cell,share:f.body && !f.body.asleep ? 0 : f.up/total}))
    b.phys.remove()
    this.embody(b)
    this.lean(b,b.mass)
    this.haunt(b,true)
    this.world.onSettle?.()
  }

  lean(b,weight) {
    for (const {body,cell,share} of b.stands) if (share) {
      if (body) this.lean(body,weight*share)
      else this.world.structure.weight(cell,weight*share)
    }
  }

  // Everything that stood on this piece starts to move again with it. Pieces
  // can lean on each other, so the whole group hands back its weight before
  // any of them forgets where it stood.
  thaw(b,leaving=false) {
    if (!b.asleep || b.gone) return
    const group=new Set([b])
    for (const piece of group) for (const other of this.bodies)
      if (other.asleep && !group.has(other) && other.stands.some(f=>f.body===piece)) group.add(other)
    for (const piece of group) {
      this.haunt(piece,false)
      this.lean(piece,-piece.mass)
    }
    for (const piece of group) {
      piece.asleep=false
      piece.stands=null
      if (leaving && piece===b) continue
      piece.phys.remove()
      this.embody(piece)
    }
  }

  children(b,node,out) {
    node.boxes??=colliders(node,this.world)
    for (const c of node.boxes) {
      const id=node.ids[0]
      out.push({
        shape:shape(c.w,c.h,c.d,.12), density:c.density, userData:node.id+1,
        position:[(c.x+c.w/2-b.ox)/SCALE,(c.y+c.h/2-b.oy)/SCALE,(c.z+c.d/2-b.oz)/SCALE],
        friction:steel.has(id)?.42:.72, restitution:timber.has(id)?.12:.04,
        category:DEBRIS, mask:STATIC|DEBRIS|CAR,
      })
    }
  }

  remove(b) {
    const k=this.bodies.indexOf(b)
    if (k<0) return
    this.thaw(b,true)
    this.bodies.splice(k,1)
    b.phys?.remove()
    b.phys=null
    b.gone=true
  }

  // ---- the standing city as collision bricks -------------------------------

  brickKey(a,b,c) { return a+this.columns*(c+this.rows*(b+8)) }

  // A hole must open at once. New rubble can wait for the next refresh.
  touch(x,y,z,filled) {
    const key=this.brickKey(x>>5,y>>5,z>>5)
    if (this.bricks.has(key)) (filled ? this.grown : this.worn).add(key)
  }

  // Only cuboids that changed are swapped. Contacts on the rest of the
  // floor keep their solver history, so a resting pile does not twitch.
  build(key,a,b,c) {
    const {world:w,physics}=this, {data,plane,width,depth}=w
    let brick=this.bricks.get(key)
    if (!brick) this.bricks.set(key,brick={a,b,c,boxes:new Map(),body:null})
    const x0=a*BRICK, y0=b*BRICK, z0=c*BRICK, next=new Set()
    const pack=(x,y,z,u,v,t)=>x+16*(y+16*(z+16*(u+17*(v+17*t))))
    if (x0>=0 && z0>=0 && x0<width && z0<depth && y0*plane<data.length) {
      let any=false, full=false
      grid.fill(0,0,SPAN**3)
      if (y0>=0) {
        for (let y=0; y<BRICK; y++) for (let z=0; z<BRICK && z0+z<depth; z++) {
          let i=w.index(x0,y0+y,z0+z)
          const k=SPAN*((z>>1)+SPAN*(y>>1))
          for (let x=0; x<BRICK; x++,i++) if (data[i] && !soft[data[i]]) { grid[k+(x>>1)]++; any=true }
        }
        // One stray cell out of eight does not stop a slab.
        if (any) for (let k=0; k<SPAN**3; k++) grid[k]=Number(grid[k]>1)
      } else if (!w.earth) {
        full=y0===-BRICK
      } else if (y0>=-w.earth.depth) {
        full=w.earth.whole(x0,z0,BRICK)
        if (!full) for (let y=0; y<BRICK; y+=FINE) for (let z=0; z<BRICK && z0+z<depth; z+=FINE) for (let x=0; x<BRICK; x+=FINE) {
          if (w.earth.get(x0+x,y0+y+1,z0+z)) { grid[(x>>1)+SPAN*((z>>1)+SPAN*(y>>1))]=1; any=true }
        }
      }
      if (full) next.add(pack(0,0,0,SPAN,SPAN,SPAN))
      else if (any) greedy(grid,SPAN,SPAN,SPAN,(x,y,z,u,v,t)=>next.add(pack(x,y,z,u,v,t)))
    }
    for (const [id,collider] of brick.boxes) if (!next.has(id)) {
      brick.body.removeCollider(collider)
      brick.boxes.delete(id)
    }
    for (const id of next) {
      if (brick.boxes.has(id)) continue
      if (physics.colliders.count>=MAX_COLLIDERS-2000) break
      brick.body??=physics.createBody({type:'static',position:[x0/SCALE,y0/SCALE,z0/SCALE]})
      const x=id%16, y=(id>>4)%16, z=(id>>8)%16, r=Math.floor(id/4096)
      const u=r%17, v=Math.floor(r/17)%17, t=Math.floor(r/289)
      brick.boxes.set(id,brick.body.addCollider({
        shape:shape(u*FINE,v*FINE,t*FINE,0),
        position:[(x+u/2)*FINE/SCALE,(y+v/2)*FINE/SCALE,(z+t/2)*FINE/SCALE],
        friction:.8, category:STATIC, mask:DEBRIS,
      }))
    }
    brick.used=this.ticks
  }

  surround() {
    if (this.ticks%5===0) {
      for (const key of this.grown) this.worn.add(key)
      this.grown.clear()
    }
    const {colliders:C,bodies:B}=this.physics, size=BRICK/SCALE, pad=.12
    for (const key of this.worn) {
      const brick=this.bricks.get(key)
      if (!brick) continue
      this.build(key,brick.a,brick.b,brick.c)
      for (const b of this.bodies.slice()) {
        if (!b.asleep || !b.stands.some(({cell})=>cell!==undefined && this.within(cell,brick) && !this.world.data[cell])) continue
        this.thaw(b)
      }
    }
    this.worn.clear()
    for (const b of this.bodies) {
      if (!b.phys || b.asleep) continue
      const slot=b.phys.slot, lift=Math.abs(b.vy)*2*STEP, side=(Math.abs(b.vx)+Math.abs(b.vz))*STEP
      for (let c=B.colliderHead[slot]; c>=0; c=C.next[c]) {
        const o=6*c, X=C.aabb
        const x0=Math.floor((X[o]-pad-side)/size), x1=Math.floor((X[o+3]+pad+side)/size)
        const y0=Math.floor((X[o+1]-pad-lift)/size), y1=Math.floor((X[o+4]+pad)/size)
        const z0=Math.floor((X[o+2]-pad-side)/size), z1=Math.floor((X[o+5]+pad+side)/size)
        for (let y=Math.max(-2,y0); y<=y1; y++) for (let z=z0; z<=z1; z++) for (let x=x0; x<=x1; x++) {
          const key=this.brickKey(x,y,z), brick=this.bricks.get(key)
          if (brick) brick.used=this.ticks
          else this.build(key,x,y,z)
        }
      }
    }
    if (this.ticks%180===0 && this.bricks.size>400) this.sweep()
  }

  within(i,{a,b,c}) {
    const {width,plane}=this.world, x=i%width
    return x>>5===a && Math.floor(i/plane)>>5===b && Math.floor(i%plane/width)>>5===c
  }

  sweep() {
    const keep=new Set(), {colliders:C,bodies:B}=this.physics, size=BRICK/SCALE
    for (const b of this.bodies) if (b.phys) for (let c=B.colliderHead[b.phys.slot]; c>=0; c=C.next[c]) {
      const o=6*c, X=C.aabb
      for (let y=Math.floor((X[o+1]-.3)/size); y<=(X[o+4]+.3)/size; y++)
        for (let z=Math.floor((X[o+2]-.3)/size); z<=(X[o+5]+.3)/size; z++)
          for (let x=Math.floor((X[o]-.3)/size); x<=(X[o+3]+.3)/size; x++) keep.add(this.brickKey(x,y,z))
    }
    for (const [key,brick] of this.bricks) if (!keep.has(key)) {
      brick.body?.remove()
      this.bricks.delete(key)
    }
  }

  // ---- vehicles -------------------------------------------------------------

  // Cars push loose pieces and are dented by falling ones.
  drive(vehicles) {
    vehicles.forEach((car,k)=>{
      let slot=this.cars[k]
      if (slot && slot.revision!==car.revision) { slot.body.remove(); slot=null }
      if (!car.voxels.length) { this.cars[k]=null; return }
      if (!slot) {
        const front=car.bounds?.front-.3 || 1.3, back=car.bounds?.back+.3 || -1.1, half=car.bounds?.width-.3 || .6
        const top=Math.max(.4,car.top-.12)
        slot=this.cars[k]={revision:car.revision,car,yaw:NaN,body:this.physics.createBody({
          type:'kinematic', position:[car.x,0,car.z],
          shape:boxShape(front-back,top,2*half), shapePosition:[(front+back)/2,.1+top/2,0],
          userData:-1-k, category:CAR, mask:DEBRIS, friction:.4,
        })}
      }
      if (slot.x===car.x && slot.z===car.z && slot.yaw===car.yaw) return
      const a=(Math.PI/2-car.yaw)/2
      if (Math.hypot((slot.x??1e9)-car.x,(slot.z??1e9)-car.z)>1) slot.body.position.set(car.x,0,car.z)
      slot.body.moveKinematic([car.x,0,car.z],[0,sine(a),0,sine(a+Math.PI/2)],STEP)
      slot.x=car.x; slot.z=car.z; slot.yaw=car.yaw
    })
  }

  // ---- one tick --------------------------------------------------------------

  step() {
    const {physics,bodies,world}=this
    this.ticks++
    let awake=0
    for (const b of bodies) {
      if (!b.phys) continue
      if (b.grip) {
        if (b.asleep) this.thaw(b)
        b.phys.velocity.set(b.vx,b.vy,b.vz)
        b.phys.angularVelocity.set(b.wx,b.wy,b.wz)
        b.phys.awake=true
        b.still=0
      }
      b.px=b.x; b.py=b.y; b.pz=b.z
      for (let i=0; i<4; i++) b.pq[i]=b.q[i]
      if (b.asleep) continue
      awake++
      b.pvx=b.vx; b.pvy=b.vy; b.pvz=b.vz
      b.sx=b.x; b.sy=b.y; b.sz=b.z
      if (b.phys.awake) b.feet.length=0
    }
    if (world.cars) this.drive(world.cars)
    if (!awake && !this.worn.size) return world.pulverize()
    this.surround()
    // Only `step(dt)` empties the queue by itself.
    physics.events.clear()
    physics.fixedStep()
    const B=physics.bodies
    for (let k=bodies.length-1; k>=0; k--) {
      const b=bodies[k]
      if (!b?.phys || b.asleep) continue
      const s=b.phys.slot, p=b.phys.position
      b.x=p.x; b.y=p.y; b.z=p.z
      for (let i=0; i<4; i++) b.q[i]=B.rot[4*s+i]
      b.vx=B.vel[6*s]; b.vy=B.vel[6*s+1]; b.vz=B.vel[6*s+2]
      b.wx=B.vel[6*s+3]; b.wy=B.vel[6*s+4]; b.wz=B.vel[6*s+5]
      b.age+=STEP
      const r=B.extent[s], v=b.vx*b.vx+b.vy*b.vy+b.vz*b.vz, w=(b.wx*b.wx+b.wy*b.wy+b.wz*b.wz)*r*r
      b.still=v<CALM*CALM && w<CALM*CALM ? b.still+STEP : 0
      if (b.y<-8.6 || !world.onLand(b.x,b.z,-40)) this.remove(b)
    }
    this.contacts()
    this.settle()
  }

  // A piece may rest on the city or on pieces that already do. What the
  // solver put to sleep as a wedged group is taken over as it lies.
  settle() {
    const wedged=[]
    for (const b of this.bodies) {
      if (!b.phys || b.asleep || b.grip) continue
      if (b.still<REST && b.phys.awake) continue
      let up=0
      for (const f of b.feet) if (!f.body || f.body.asleep) up+=f.up
      // A shard jammed in a gap has no foot at all.
      if (up>.55*b.mass*GRAVITY*STEP || b.still>2) this.freeze(b)
      else if (!b.phys.awake) wedged.push(b)
    }
    for (const b of wedged) this.freeze(b)
  }

  contacts() {
    const {physics,world}=this, {events:E,colliders:C}=physics
    const owner=handle=>{
      const slot=physics.colliderSlotOf(handle)
      return slot<0 ? 0 : C.userData[slot]
    }
    const strikes=[], {nodes}=world.structure
    const press=(node,sign,e,J,first,by)=>{
      // Only a blow wakes a settled piece. What lies quietly on top of it may
      // be many times heavier and would otherwise wake it on every step.
      if (node.body.asleep) {
        if (!by || first>RUSH || by.pvx*by.pvx+by.pvy*by.pvy+by.pvz*by.pvz>RUSH*RUSH) node.body.knock+=J
        return
      }
      node.fx+=sign*E.normal[3*e]*J; node.fy+=sign*E.normal[3*e+1]*J; node.fz+=sign*E.normal[3*e+2]*J
      const body=node.body
      body.pressed.add(node)
      if (first>(body.speed??0)) body.speed=first
    }
    for (let e=0; e<E.count; e++) {
      if (E.type[e]>2) continue
      const J=E.impulse[e]
      if (!(J>0)) continue
      const a=owner(E.colliderA[e]), b=owner(E.colliderB[e]), first=E.type[e]===1 ? E.speed[e] : 0
      const na=a>0 ? nodes[a-1] : null, nb=b>0 ? nodes[b-1] : null
      if (na?.body) press(na,-1,e,J,first,nb?.body)
      if (nb?.body) press(nb,1,e,J,first,na?.body)
      // `up` is the part of the impulse that holds the upper piece.
      const up=E.normal[3*e+1]*J
      if (nb?.body && !nb.body.asleep && up>0 && (na?.body || !a)) this.foot(nb.body,na?.body,up,e)
      if (na?.body && !na.body.asleep && up<0 && (nb?.body || !b)) this.foot(na.body,nb?.body,-up,e)
      const node=na?.body && !na.body.asleep ? na : nb?.body && !nb.body.asleep ? nb : na ?? nb
      if (a<0 || b<0) {
        if (node?.body) strikes.push({car:this.cars[-1-Math.min(a,b)]?.car,J,node,point:[E.point[3*e],E.point[3*e+1],E.point[3*e+2]]})
      } else if ((!a || !b) && node?.body && E.point[3*e+1]>.02) {
        const away=a ? .05 : -.05
        strikes.push({J,node,speed:first,x:E.point[3*e]+away*E.normal[3*e],
          y:E.point[3*e+1]+away*E.normal[3*e+1],z:E.point[3*e+2]+away*E.normal[3*e+2]})
      } else if (first>1.3 && node?.body) world.landed(node,first,E.point[3*e],E.point[3*e+1],E.point[3*e+2])
    }
    for (const s of strikes) {
      if (s.car) world.onDent?.(s.car,s.point,s.J,s.node.body)
      else world.struck(s)
    }
    // A settled piece moves again when it is hit harder than it is heavy.
    for (const b of this.bodies.slice()) {
      if (b.asleep && b.knock>.9*b.mass*GRAVITY*STEP) this.thaw(b)
      b.knock=0
    }
    world.shatter()
  }

  foot(b,other,up,e) {
    if (b.still<REST-2*STEP) return
    if (other) { b.feet.push({body:other,up}); return }
    const {point:P}=this.physics.events
    const cell=this.world.under(P[3*e],P[3*e+1]-.05,P[3*e+2])
    b.feet.push({cell,up})
  }

  // Resting pieces are solid to a player and to a car. Their cells are
  // looked up in a hash and never written into the city.
  haunt(b,on) {
    const {ghosts,world:w}=this
    if (!on) {
      if (b.haunts) for (const i of b.haunts) if (ghosts.get(i)===b) ghosts.delete(i)
      b.haunts=null
      return
    }
    b.haunts=[]
    this.cells(b,(x,y,z)=>{
      const a=Math.floor(x*SCALE), c=Math.floor(y*SCALE), d=Math.floor(z*SCALE)
      if (c<0 || !w.inside(a,c,d)) return
      const i=w.index(a,c,d)
      if (w.data[i] || ghosts.has(i)) return
      ghosts.set(i,b)
      b.haunts.push(i)
    })
  }

  cells(b,visit,nodes=b.nodes) {
    const {width,plane}=this.world, [x,y,z,w]=b.q
    const r=[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y), 2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),
      2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]
    for (const n of nodes) for (let k=0; k<n.cells.length; k++) {
      const i=n.cells[k], u=i%width
      const a=(u+.5-b.ox)/SCALE, c=(Math.floor(i/plane)+.5-b.oy)/SCALE, d=((i%plane-u)/width+.5-b.oz)/SCALE
      visit(b.x+r[0]*a+r[1]*c+r[2]*d,b.y+r[3]*a+r[4]*c+r[5]*d,b.z+r[6]*a+r[7]*c+r[8]*d,n.ids[k],n,k)
    }
  }

  // Blocks that would stand inside the city or the ground after this move.
  meets(b,move) {
    const {world:w}=this, r=unrotate(b.q,move).map(v=>v*SCALE), hit=[]
    const axis=Math.abs(r[1])>=Math.abs(r[0]) && Math.abs(r[1])>=Math.abs(r[2]) ? 1 : Math.abs(r[0])>Math.abs(r[2]) ? 0 : 2
    const [u,v]=[[1,2],[0,2],[0,1]][axis], at=[0,0,0], com=[b.ox,b.oy,b.oz]
    for (const n of b.nodes) {
      search:for (const box of n.boxes) {
        const low=[box.x,box.y,box.z], size=[box.w,box.h,box.d]
        at[axis]=low[axis]+(r[axis]>0 ? size[axis]-.3 : .3)-com[axis]+r[axis]
        for (let k=0; k<5; k++) {
          at[u]=low[u]+size[u]*(k===4 ? .5 : k&1 ? .92 : .08)-com[u]+r[u]
          at[v]=low[v]+size[v]*(k===4 ? .5 : k&2 ? .92 : .08)-com[v]+r[v]
          const p=rotate(b.q,at)
          const y=Math.floor(b.sy*SCALE+p[1])
          if ((y>=0 || w.earth) && !w.get(Math.floor(b.sx*SCALE+p[0]),y,Math.floor(b.sz*SCALE+p[2]))) continue
          hit.push(n)
          break search
        }
      }
    }
    return hit
  }

  // Colliders leave out the ragged rim of a block. A tool has to hit what the
  // player sees, so follow the ray through the cells themselves.
  ray(eye,dir,range) {
    const length=Math.hypot(...dir), aim=dir.map(v=>v/length), {extent}=this.physics.bodies
    let best=null, reach=range*SCALE
    for (const b of this.bodies) {
      if (!b.phys) continue
      const way=[eye[0]-b.x,eye[1]-b.y,eye[2]-b.z], r=extent[b.phys.slot]+.5
      const along=Math.max(0,-(way[0]*aim[0]+way[1]*aim[1]+way[2]*aim[2]))
      if (along>range+r || way.reduce((n,v,k)=>n+(v+aim[k]*along)**2,0)>r*r) continue
      const p=unrotate(b.q,way), v=unrotate(b.q,aim)
      const from=[p[0]*SCALE+b.ox,p[1]*SCALE+b.oy,p[2]*SCALE+b.oz]
      for (const node of b.nodes) {
        const hit=pierce(node,from,v,reach,this.world)
        if (!hit) continue
        reach=hit.t
        best={body:b,node,...hit}
      }
    }
    if (!best) return null
    const {body,node,id,t,face}=best, distance=t/SCALE
    return {body,node,id,distance,point:eye.map((v,k)=>v+aim[k]*distance),normal:rotate(body.q,face)}
  }
}

// First cell of one block that a ray meets. All values are in cells.
function pierce(node,from,dir,reach,{width,plane}) {
  let hull=node.hull
  if (hull?.cells!==node.cells) {
    hull=node.hull={cells:node.cells,at:null,lo:[1e9,1e9,1e9],hi:[-1,-1,-1]}
    for (const i of node.cells) {
      const x=i%width, c=[x,Math.floor(i/plane),(i%plane-x)/width]
      for (let k=0; k<3; k++) { hull.lo[k]=Math.min(hull.lo[k],c[k]); hull.hi[k]=Math.max(hull.hi[k],c[k]+1) }
    }
  }
  let t=0, end=reach, axis=-1
  for (let k=0; k<3; k++) {
    if (Math.abs(dir[k])<1e-9) {
      if (from[k]<hull.lo[k] || from[k]>=hull.hi[k]) return null
      continue
    }
    const near=((dir[k]>0 ? hull.lo[k] : hull.hi[k])-from[k])/dir[k]
    if (near>t) { t=near; axis=k }
    end=Math.min(end,((dir[k]>0 ? hull.hi[k] : hull.lo[k])-from[k])/dir[k])
  }
  if (t>=end) return null
  hull.at??=new Map(node.cells.map((i,k)=>[i,k]))
  const cell=[0,1,2].map(k=>Math.min(hull.hi[k]-1,Math.max(hull.lo[k],Math.floor(from[k]+dir[k]*(t+1e-6)))))
  const next=[0,1,2].map(k=>Math.abs(dir[k])<1e-9 ? Infinity : (cell[k]+Number(dir[k]>0)-from[k])/dir[k])
  while (t<end) {
    const k=hull.at.get(cell[0]+cell[2]*width+cell[1]*plane)
    if (k!==undefined) {
      const face=[0,0,0]
      if (axis<0) axis=[0,1,2].reduce((m,j)=>Math.abs(dir[j])>Math.abs(dir[m]) ? j : m,0)
      face[axis]=-Math.sign(dir[axis])
      return {t,id:node.ids[k],face}
    }
    axis=next[0]<next[1] ? 0 : 1
    if (next[2]<next[axis]) axis=2
    t=next[axis]
    next[axis]+=1/Math.abs(dir[axis])
    cell[axis]+=Math.sign(dir[axis])
  }
  return null
}

// Math.sin may differ in its last bit between browsers. The yaw of a car
// enters the shared simulation, so evaluate it from plain arithmetic.
function sine(a) {
  a-=2*Math.PI*Math.round(a/(2*Math.PI))
  if (a>Math.PI/2) a=Math.PI-a
  if (a<-Math.PI/2) a=-Math.PI-a
  const s=a*a
  return a*(1+s*(-1/6+s*(1/120+s*(-1/5040+s*(1/362880-s/39916800)))))
}
export { BLEND, soft }
