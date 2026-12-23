import { M, density, foliage, paintedMetal, paintedStone } from './materials.js'
import { Lattice, hash } from './lattice.js'
import { STEP } from './rigid.js'

// Every connected solid is a graph. A node is one jagged block of about
// 1.5 m, a bond is the joint between two of them. Gravity flows from node to
// node down to the quay, and a joint that carries more than it can hold breaks.
export const RUBBLE = 255
// Slivers belong to a neighbour outside their own lattice region.
// While a block is rebuilt its cells are held, then taken by the new part.
const ALIAS = 254, HELD = 253, TAKEN = 252, LABELS = 250, MAX_NODES = 7000, SLIVER = 56
const GRAVITY = 10

// Load that one cell face carries, in cells of weight. Joints of a finished
// building are proven by the load they already hold, times the reserve below.
const COMPRESSION = 650, TENSION = 130, SHEAR = 105, RESERVE = 2.5
// A floor that sticks out is a lever. This is the moment that a joint one cell
// wide and one cell thick resists; it grows with the square of the thickness.
const BENDING = 500, MASONRY = .2
// Share of the load of one side that a joint between two of them holds alone.
const LOPSIDED = .8
const WAVE = 3
// Fire nibbles at a building many times a second. Its loads are worked out
// again with every fourth wave, so a burning street costs what one fall does.
const SINGE = 4

const strength = new Float32Array(256).fill(1)
for (const id of [M.Steel]) strength[id]=3.2
for (const id of [M.Iron,...paintedMetal]) strength[id]=2.6
for (const id of [M.Concrete]) strength[id]=1.6
for (const id of [M.Stone,M.Slate]) strength[id]=1.35
for (const id of [M.Wood,M.Plank,M.Red,M.RedDark,M.RedLight,M.White,M.Cream,M.Teal,M.TealDark,M.TealLight]) strength[id]=.8
for (const id of [M.Tin,M.Roof]) strength[id]=.6
for (const id of [M.Glass,M.Glow,M.Lamp,M.Tail]) strength[id]=.1
for (const id of [M.Leaf,M.Pine,M.Grass,M.Moss,...foliage]) strength[id]=.12
for (const id of [M.Ember,M.Char]) strength[id]=.8
// Steel and reinforced concrete bend as well as they push. Bricks and stones
// only push: take a pier away and the masonry above it cracks open.
const flexure = Float32Array.from(strength)
flexure[M.Concrete]=1.2
for (const id of [M.Brick,M.Stone,M.Slate,...paintedStone]) flexure[id]=MASONRY
export { strength }

export class Node {
  next=null; label=0; cells=[]; ids=null
  mass=0; x=0; y=0; z=0
  base=0; footing=0; loose=false; leaf=false
  bonds=[]
  phi=0; dead=0; extra=0; press=0; through=0; px=0; pz=0; tx=0; tz=0; lean=null; burnt=0; fx=0; fy=0; fz=0
  body=null; slot=0; visit=0; boxes=null; revision=0
  constructor(id,key) { this.id=id; this.key=key }
  get grounded() { return this.base>0 && !this.loose }
}

// `up` faces are horizontal and carry the weight of `b` standing on `a`
// (or the reverse when `sign` is negative). `side` faces are vertical.
class Bond {
  up=0; side=0; su=0; ss=0; sb=0; sign=0; proven=0; ratio=0
  // Extent of the contact in cells, and what bending does to it.
  x0=1e9; x1=-1; y0=1e9; y1=-1; z0=1e9; z1=-1
  moment=0; worst=0; bent=0; thick=1
  constructor(a,b) { this.a=a; this.b=b }
  other(n) { return this.a===n ? this.b : this.a }
  get stiffness() { return this.su+.4*this.ss }
  capacity(compressed) {
    const sound=1-.86*Math.max(this.a.burnt,this.b.burnt)
    return sound*Math.max(this.su*(compressed ? COMPRESSION : TENSION)+this.ss*SHEAR,this.proven*(this.up+this.side))
  }
  // What the same faces hold against bending over the depth of the contact.
  get lever() {
    const sound=1-.86*Math.max(this.a.burnt,this.b.burnt)
    return sound*this.thick*Math.max(this.sb*BENDING,this.bent*(this.up+this.side))
  }
  face(i,axis,a,b,width,plane) {
    const s=Math.min(strength[a],strength[b])
    this.sb+=Math.min(flexure[a],flexure[b])
    const x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
    if (x<this.x0) this.x0=x
    if (x>this.x1) this.x1=x
    if (y<this.y0) this.y0=y
    if (y>this.y1) this.y1=y
    if (z<this.z0) this.z0=z
    if (z>this.z1) this.z1=z
    if (axis) { this.up++; this.su+=s; this.sign+=axis } else { this.side++; this.ss+=s }
  }
}

function unlink(bond) {
  for (const n of [bond.a,bond.b]) {
    const k=n.bonds.indexOf(bond)
    if (k>=0) n.bonds.splice(k,1)
  }
}

// Conjugate gradients on the scalar load-flow problem, warm started with the
// previous solution. Reused typed arrays keep a wave free of garbage.
class Solver {
  size=0
  reserve(n,edges) {
    if (n>this.size) {
      this.size=n=Math.ceil(n*1.4)
      for (const key of ['x','r','p','q','diag','rhs','inv']) this[key]=new Float64Array(n)
      this.row=new Int32Array(n+1)
    }
    if (!this.col || edges>this.col.length) {
      this.col=new Int32Array(Math.ceil(edges*1.4))
      this.val=new Float64Array(this.col.length)
    }
  }

  // `free` systems have no fixed support. Their loads must sum to zero.
  run(nodes,accept,load,limit=140,free=false) {
    const n=nodes.length
    let edges=0
    for (let i=0; i<n; i++) { nodes[i].slot=i; edges+=nodes[i].bonds.length }
    this.reserve(n,edges)
    const {x,r,p,q,diag,rhs,inv,row,col,val}=this
    let k=0, norm=0
    for (let i=0; i<n; i++) {
      const node=nodes[i]
      row[i]=k
      let d=!free && node.grounded ? node.base*6 : 0
      for (const bond of node.bonds) {
        const other=bond.a===node ? bond.b : bond.a
        if (!accept(node,other)) continue
        const s=bond.stiffness
        d+=s
        col[k]=other.slot
        val[k++]=s
      }
      diag[i]=d
      inv[i]=1/Math.max(1e-6,d)
      x[i]=node.phi
      rhs[i]=load(node)
      norm+=rhs[i]*rhs[i]
    }
    row[n]=k
    let rz=0
    for (let i=0; i<n; i++) {
      let s=rhs[i]-diag[i]*x[i]
      for (let j=row[i]; j<row[i+1]; j++) s+=val[j]*x[col[j]]
      r[i]=s
      p[i]=inv[i]*s
      rz+=s*p[i]
    }
    const goal=norm*4e-6
    let done=false
    for (let step=0; step<limit; step++) {
      let pq=0, rr=0
      for (let i=0; i<n; i++) {
        let s=diag[i]*p[i]
        for (let j=row[i]; j<row[i+1]; j++) s-=val[j]*p[col[j]]
        q[i]=s
        pq+=p[i]*s
      }
      if (!(pq>1e-12)) { done=true; break }
      const alpha=rz/pq
      let next=0
      for (let i=0; i<n; i++) {
        x[i]+=alpha*p[i]
        r[i]-=alpha*q[i]
        rr+=r[i]*r[i]
        next+=r[i]*r[i]*inv[i]
      }
      if (rr<=goal) { done=true; break }
      const beta=next/rz
      rz=next
      for (let i=0; i<n; i++) p[i]=inv[i]*r[i]+beta*p[i]
    }
    for (let i=0; i<n; i++) nodes[i].phi=x[i]
    return done
  }
}

const solver=new Solver()
const everyBond=()=>true
// Two blocks that both stand on the quay hold each other up only sideways.
// Leaving that joint out keeps the pavement from linking the whole town.
const carries=(a,b)=>!(a.grounded && b.grounded)

export class Structure {
  constructor(world) {
    this.world=world
    this.lattice=new Lattice(world.width,world.data.length/world.plane,world.depth)
    this.reset()
  }

  reset() {
    this.heads=new Array(this.lattice.count).fill(null)
    this.aliases=new Map()
    this.nodes=[]
    this.dirty=new Set()
    this.singed=new Set()
    this.waves=0
    this.stale=new Set()
    this.loaded=new Set()
    this.stamp=0
    this.wait=0
  }

  keyOf(i) {
    const w=this.world, x=i%w.width, y=Math.floor(i/w.plane)
    return this.lattice.key(x,y,(i%w.plane-x)/w.width)
  }

  at(i) {
    const label=this.world.marks[i]
    if (!label || label===RUBBLE) return null
    if (label===ALIAS) return this.aliases.get(i) ?? null
    for (let n=this.heads[this.keyOf(i)]; n; n=n.next) if (n.label===label) return n
    return null
  }

  near(x,y,z) {
    const w=this.world
    return w.inside(x,y,z) ? this.at(w.index(x,y,z)) : null
  }

  add(key) {
    const node=new Node(this.nodes.length,key)
    this.nodes.push(node)
    return node
  }

  // Collect one connected block inside its lattice region. Faces on the
  // region border are returned as [cell, neighbour, axis] triples.
  flood(start,key,faces) {
    const {world:w,lattice}=this, {data,marks,width,plane,depth}=w
    const node=this.add(key)
    let label=1
    for (let n=this.heads[key]; n; n=n.next) label=Math.max(label,n.label+1)
    node.label=Math.min(label,LABELS)
    node.next=this.heads[key]
    this.heads[key]=node
    const cells=node.cells
    marks[start]=node.label
    cells.push(start)
    const visit=(i,j,x,y,z,axis)=>{
      const id=data[j]
      if (!id || marks[j]===RUBBLE) return
      const k=lattice.key(x,y,z)
      if (k!==key) faces.push(i,j,axis,k)
      else if (!marks[j]) {
        marks[j]=node.label
        cells.push(j)
      }
    }
    const top=data.length
    for (let n=0; n<cells.length; n++) {
      const i=cells[n], x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width
      if (x>0) visit(i,i-1,x-1,y,z,0)
      if (x+1<width) visit(i,i+1,x+1,y,z,0)
      if (z>0) visit(i,i-width,x,y,z-1,0)
      if (z+1<depth) visit(i,i+width,x,y,z+1,0)
      if (y>0) visit(i,i-plane,x,y-1,z,-1)
      if (i+plane<top) visit(i,i+plane,x,y+1,z,1)
    }
    this.weigh(node)
    return node
  }

  weigh(node) {
    const {data,width,plane,earth}=this.world, ids=node.ids
    let mass=0,sx=0,sy=0,sz=0,base=0,burnt=0
    for (let k=0; k<node.cells.length; k++) {
      const i=node.cells[k], x=i%width, y=Math.floor(i/plane), id=ids ? ids[k] : data[i], m=density[id]
      if (id===M.Ember || id===M.Char) burnt++
      mass+=m; sx+=m*x; sy+=m*y; sz+=m*(i%plane-x)/width
      if (!ids && y===0 && !earth?.open.has(i)) base++
    }
    node.mass=mass
    node.x=sx/mass+.5; node.y=sy/mass+.5; node.z=sz/mass+.5
    node.base=base
    node.burnt=burnt/node.cells.length
    node.boxes=null
    node.revision++
  }

  // Join a new block to the labelled ones around it. Unlabelled cells on
  // the far side of a face are handed to `frontier`.
  link(node,faces,frontier) {
    const {marks,data,width,plane}=this.world
    let last=null, lastKey=-1, lastLabel=-1
    const joined=new Map()
    for (let k=0; k<faces.length; k+=4) {
      const i=faces[k], j=faces[k+1], axis=faces[k+2], key=faces[k+3], label=marks[j]
      if (!label) { frontier?.push(j,key,node.id); continue }
      if (label===ALIAS) {
        last=this.aliases.get(j)
        lastKey=-1
      } else if (key!==lastKey || label!==lastLabel) {
        lastKey=key; lastLabel=label
        for (last=this.heads[key]; last && last.label!==label; last=last.next);
      }
      if (!last || last===node) continue
      let bond=joined.get(last)
      if (bond===undefined) {
        joined.set(last,bond=new Bond(node,last))
        node.bonds.push(bond)
        last.bonds.push(bond)
      }
      bond.face(i,axis,data[i],data[j],width,plane)
    }
  }

  // Label the whole solid around a cell. A pavement block reached from
  // another pavement block is a leaf: it needs no neighbours of its own.
  grow(start) {
    const {world:w}=this, {marks}=w
    if (!w.data[start] || marks[start]) return this.at(start)
    const fresh=[], frontier=[start,this.keyOf(start),-1]
    this.spread(frontier,fresh)
    this.prove(this.absorb(fresh))
    return this.at(start)
  }

  spread(frontier,fresh) {
    const {marks}=this.world
    for (let k=0; k<frontier.length; k+=3) {
      const i=frontier[k]
      if (marks[i]) continue
      const from=frontier[k+2]<0 ? null : this.nodes[frontier[k+2]]
      const faces=[], node=this.flood(i,frontier[k+1],faces)
      node.fresh=true
      fresh.push(node)
      const stop=fresh.length>=MAX_NODES
      node.leaf=stop || !!from?.grounded && node.grounded
      if (stop && !node.base) node.base=node.cells.length
      this.link(node,faces,node.leaf ? null : frontier)
    }
  }

  // A wall that clips the corner of a region leaves a few cells there.
  // They join the neighbour with the widest contact.
  absorb(fresh) {
    const {marks}=this.world, grown=new Set()
    for (const node of fresh) {
      if (node.cells.length>=SLIVER || !node.bonds.length) continue
      let best=null, most=0
      for (const bond of node.bonds) {
        const area=bond.up+bond.side
        if (area>most) { most=area; best=bond }
      }
      const into=best.other(node)
      for (const i of node.cells) {
        marks[i]=ALIAS
        this.aliases.set(i,into)
        into.cells.push(i)
      }
      for (const bond of node.bonds.slice()) {
        const other=bond.other(node)
        unlink(bond)
        if (other===into) continue
        let joint=into.bonds.find(b=>b.other(into)===other)
        if (!joint) {
          joint=new Bond(into,other)
          into.bonds.push(joint)
          other.bonds.push(joint)
        }
        for (const k of ['x0','y0','z0']) joint[k]=Math.min(joint[k],bond[k])
        for (const k of ['x1','y1','z1']) joint[k]=Math.max(joint[k],bond[k])
        joint.up+=bond.up; joint.side+=bond.side; joint.su+=bond.su; joint.ss+=bond.ss; joint.sb+=bond.sb
        joint.sign+=(bond.a===node)===(joint.a===into) ? bond.sign : -bond.sign
      }
      into.leaf&&=node.leaf
      into.fresh=true
      grown.add(into)
      this.forget(node)
      node.gone=true
    }
    for (const node of grown) if (!node.gone) this.weigh(node)
    return fresh.filter(n=>!n.gone)
  }

  // An unexplored pavement block that is hit or undermined looks around.
  explore(node) {
    if (!node.leaf) return
    node.leaf=false
    const faces=[], fresh=[], frontier=[], {world:w,lattice}=this
    for (const i of node.cells) {
      const x=i%w.width, y=Math.floor(i/w.plane), z=(i%w.plane-x)/w.width
      for (const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
        if (!w.inside(x+dx,y+dy,z+dz)) continue
        const j=w.index(x+dx,y+dy,z+dz)
        if (w.data[j] && !w.marks[j]) faces.push(i,j,dy,lattice.key(x+dx,y+dy,z+dz))
      }
    }
    for (let k=0; k<faces.length; k+=4) frontier.push(faces[k+1],faces[k+3],node.id)
    this.spread(frontier,fresh)
    if (fresh.length) this.prove(this.absorb(fresh))
  }

  // A standing building has already proven that its joints hold. Record
  // the load of each one before the first cut changes the flow.
  prove(fresh) {
    const stamp=++this.stamp
    for (const seed of fresh) {
      if (seed.visit===stamp) continue
      const {nodes}=this.region(seed,stamp)
      solver.run(nodes,carries,n=>n.mass+n.dead,600)
      this.levers(nodes,true)
      for (const n of nodes) {
        if (!n.fresh) continue
        for (const bond of n.bonds) {
          const area=bond.up+bond.side
          if (!area || bond.proven) continue
          bond.proven=RESERVE*Math.abs(bond.a.phi-bond.b.phi)*bond.stiffness/area
          bond.bent=Math.max(RESERVE*bond.moment,LOPSIDED*bond.worst)/area/bond.thick
        }
        if (n.base) n.footing=Math.max(COMPRESSION,RESERVE*6*n.phi)
      }
    }
    for (const n of fresh) n.fresh=false
  }

  region(seed,stamp=++this.stamp) {
    const nodes=[seed]
    let supported=false
    seed.visit=stamp
    for (let k=0; k<nodes.length; k++) {
      const n=nodes[k]
      if (n.grounded) supported=true
      for (const bond of n.bonds) {
        const other=bond.a===n ? bond.b : bond.a
        if (other.visit===stamp || !carries(n,other)) continue
        other.visit=stamp
        nodes.push(other)
      }
    }
    return {nodes,supported}
  }

  // Label everything a cut is about to touch while it is still whole.
  prepare(cells) {
    const {data,marks}=this.world
    for (const i of cells) {
      if (i<0 || !data[i] || marks[i]===RUBBLE) continue
      if (!marks[i]) this.grow(i)
      else {
        const n=this.at(i)
        if (n?.leaf) this.explore(n)
      }
    }
  }

  forget(node) {
    const {heads}=this
    if (node.key<0) { this.nodes[node.id]=undefined; return }
    if (heads[node.key]===node) heads[node.key]=node.next
    else for (let n=heads[node.key]; n; n=n.next) if (n.next===node) { n.next=node.next; break }
    node.next=null
    this.dirty.delete(node)
    this.singed.delete(node)
    this.stale.delete(node)
    this.loaded.delete(node)
    this.nodes[node.id]=undefined
  }

  // The block leaves the city with a falling piece. It keeps its joints.
  lift(node) {
    for (const i of node.cells) if (this.world.marks[i]===ALIAS) this.aliases.delete(i)
    this.forget(node)
    this.nodes[node.id]=node
    node.base=0
    node.dead=node.extra=node.press=0
  }

  retire(nodes) {
    for (const n of nodes) {
      for (const bond of n.bonds.slice()) unlink(bond)
      this.nodes[n.id]=undefined
      n.body=null
    }
  }

  join(a,b,like,share) {
    const bond=new Bond(a,b)
    for (const key of ['up','side','su','ss']) bond[key]=like[key]*share
    bond.sign=like.sign
    bond.proven=like.proven
    a.bonds.push(bond)
    b.bonds.push(bond)
  }

  // Cells vanished from these blocks. What is left may have come apart.
  rebuild(touched,calm=false) {
    const {data,marks}=this.world, {aliases}=this, due=calm ? this.singed : this.dirty
    for (const node of touched) {
      if (node.body || !this.nodes[node.id]) continue
      const {bonds,cells}=node, inherit=new Map(bonds.map(b=>[b.other(node),b]))
      for (const bond of bonds.slice()) unlink(bond)
      this.forget(node)
      for (const i of cells) {
        const label=marks[i]
        if (label===ALIAS ? aliases.get(i)!==node : label!==node.label) continue
        if (label===ALIAS) aliases.delete(i)
        marks[i]=data[i] ? HELD : 0
      }
      for (const other of inherit.keys()) due.add(other)
      for (const start of cells) {
        if (marks[start]!==HELD) continue
        const part=this.island(start,node.key,inherit), share=part.cells.length/cells.length
        part.phi=node.phi
        part.leaf=node.leaf
        part.footing=node.footing
        part.loose=node.loose
        part.dead=node.dead*share
        part.extra=node.extra*share
        due.add(part)
      }
    }
    if (!calm) this.wait=0
  }

  // Take one connected island out of the held cells. Its faces against other
  // blocks keep the joints that were there before.
  island(start,key,inherit) {
    const {data,marks,width,plane}=this.world, part=this.add(key), {cells}=part
    const steps=[-1,1,-width,width,-plane,plane], joined=new Map()
    let label=1
    for (let n=this.heads[key]; n; n=n.next) label=Math.max(label,n.label+1)
    part.label=Math.min(label,LABELS)
    part.next=this.heads[key]
    this.heads[key]=part
    marks[start]=TAKEN
    cells.push(start)
    for (let n=0; n<cells.length; n++) {
      const i=cells[n]
      for (let k=0; k<6; k++) {
        const j=i+steps[k], mark=marks[j]
        if (!mark || mark===TAKEN || mark===RUBBLE) continue
        if (mark===HELD) {
          marks[j]=TAKEN
          cells.push(j)
          continue
        }
        const other=data[j] ? this.at(j) : null
        if (!other || other===part) continue
        let bond=joined.get(other)
        if (bond===undefined) {
          const old=inherit.get(other)
          bond=old ? new Bond(part,other) : null
          joined.set(other,bond)
          if (bond) { bond.proven=old.proven; bond.bent=old.bent; part.bonds.push(bond); other.bonds.push(bond) }
        }
        bond?.face(i,k===4 ? -1 : k===5 ? 1 : 0,data[i],data[j],width,plane)
      }
    }
    for (const i of cells) {
      if (this.keyOf(i)===key) marks[i]=part.label
      else { marks[i]=ALIAS; this.aliases.set(i,part) }
    }
    this.weigh(part)
    return part
  }

  // The ground under these cells has been dug away.
  undermine(cells) {
    for (const i of cells) {
      if (!this.world.data[i]) continue
      if (!this.world.marks[i]) this.grow(i)
      const n=this.at(i)
      if (!n) continue
      this.explore(n)
      this.weigh(n)
      this.dirty.add(n)
    }
    this.wait=0
  }

  // Debris resting on a floor presses on it for as long as it lies there.
  bear(node,impulse) {
    node.press+=impulse
    this.loaded.add(node)
  }

  weight(i,amount) {
    const node=i>=0 && this.at(i)
    if (!node) return
    node.dead=Math.max(0,node.dead+amount)
    this.loaded.add(node)
  }

  // Fire eats the strength of a block before it eats the block.
  weaken(nodes) {
    for (const node of nodes) {
      const before=node.burnt
      this.weigh(node)
      if (node.burnt>before+.08) this.singed.add(node)
    }
  }

  break(bond) {
    unlink(bond)
    this.dirty.add(bond.a)
    this.dirty.add(bond.b)
  }

  // One wave of failures. The most overloaded joints go first and the
  // load moves on to the rest, which gives a collapse its visible front.
  step() {
    if (this.stale.size) {
      const stale=[...this.stale]
      this.stale.clear()
      this.rebuild(stale)
    }
    this.ticks=(this.ticks??0)+1
    if (--this.wait>0) return
    this.wait=WAVE
    for (const n of this.loaded) {
      const force=n.press/(this.ticks*STEP*GRAVITY), before=n.extra+(n.last??0)
      n.press=0
      n.extra+=(force-n.extra)*.4
      if (n.extra<.5) { n.extra=0; this.loaded.delete(n) }
      if (Math.abs(n.extra+n.dead-(n.felt??0))>.06*(n.mass+n.extra+n.dead)+12) {
        n.felt=n.extra+n.dead
        this.dirty.add(n)
      }
    }
    this.ticks=0
    if (++this.waves%SINGE===0 && this.singed.size) {
      for (const n of this.singed) this.dirty.add(n)
      this.singed.clear()
    }
    if (!this.dirty.size) return
    const seeds=[...this.dirty], stamp=++this.stamp
    this.dirty.clear()
    for (const seed of seeds) {
      if (seed.visit===stamp || seed.body || !this.nodes[seed.id]) continue
      const {nodes,supported}=this.region(seed,stamp)
      if (!supported) this.world.fall(nodes)
      else this.fail(nodes)
    }
  }

  // Follow the load from the far end of every floor to its support. A load
  // that does not stand above the contact which carries it bends that joint,
  // and the joint hands the moment on to the next block. Two sides of a floor
  // hold each other in balance. For a plain beam this gives the textbook
  // wL²/8 between two walls and wL²/2 when one of them is gone.
  // A crane or a wall between two floors only bends once one side is gone, so
  // `proving` also adds up what each side would do alone.
  levers(nodes,proving=false) {
    const order=nodes.slice().sort((a,b)=>b.phi-a.phi || a.id-b.id)
    for (const n of nodes) {
      const own=n.through=n.mass+n.dead+n.extra
      n.px=own*n.x; n.pz=own*n.z
      n.tx=n.tz=0
      if (proving) n.lean=[0,0,0,0]
    }
    const outs=[], side=[0,0,0,0]
    for (const n of order) {
      const x=n.px/n.through, z=n.pz/n.through
      let tx=n.tx, tz=n.tz, total=0
      outs.length=0
      for (const bond of n.bonds) {
        const next=bond.a===n ? bond.b : bond.a
        if (next.phi>n.phi || next.phi===n.phi && next.id<=n.id || !carries(n,next)) continue
        const flow=(n.phi-next.phi)*bond.stiffness
        tx+=flow*(x-Math.min(bond.x1+1,Math.max(bond.x0,x)))
        tz+=flow*(z-Math.min(bond.z1+1,Math.max(bond.z0,z)))
        total+=flow
        outs.push(bond,next,flow)
      }
      // The quay under a block takes any moment.
      if (n.grounded) tx=tz=0
      let most=0
      if (proving && !n.grounded && total>0) {
        for (let i=0; i<4; i++) side[i]=n.lean[i]
        for (let k=0; k<outs.length; k+=3) {
          const bond=outs[k], flow=outs[k+2]
          const dx=n.x-Math.min(bond.x1+1,Math.max(bond.x0,n.x)), dz=n.z-Math.min(bond.z1+1,Math.max(bond.z0,n.z))
          side[dx>0 ? 0 : 1]+=flow*Math.abs(dx)
          side[dz>0 ? 2 : 3]+=flow*Math.abs(dz)
        }
        most=Math.sqrt(Math.max(side[0],side[1])**2+Math.max(side[2],side[3])**2)
      }
      const turn=Math.sqrt(tx*tx+tz*tz)
      for (let k=0; k<outs.length; k+=3) {
        const bond=outs[k], next=outs[k+1], flow=outs[k+2], flat=bond.up/(bond.up+bond.side)
        next.through+=flow
        const x=(bond.x0+bond.x1+1)/2, z=(bond.z0+bond.z1+1)/2
        next.px+=flow*x
        next.pz+=flow*z
        // Blocks that stand on a broad joint would first have to tip over it.
        const wide=turn>0 ? flat*(Math.abs(tx)*(bond.x1-bond.x0+1)+Math.abs(tz)*(bond.z1-bond.z0+1))/turn : 0
        const share=flow/total, moment=Math.max(0,turn*share-flow*wide/2)
        bond.moment=moment
        bond.thick=Math.max(wide,bond.y1-bond.y0+1)
        if (moment>0) { next.tx+=tx/turn*moment; next.tz+=tz/turn*moment }
        if (!proving) continue
        const passed=Math.max(0,most*share-flow*wide/2), {lean}=next
        bond.worst=Math.max(moment,passed)
        if (passed>0) for (let i=0; i<4; i++) lean[i]+=side[i]*passed/most
        lean[x>next.x ? 0 : 1]+=flow*Math.abs(x-next.x)
        lean[z>next.z ? 2 : 3]+=flow*Math.abs(z-next.z)
      }
    }
  }

  fail(nodes) {
    const settled=solver.run(nodes,carries,n=>n.mass+n.dead+n.extra)
    this.levers(nodes)
    let worst=0
    const over=[]
    for (const n of nodes) {
      if (n.grounded) {
        const ratio=6*n.phi/Math.max(COMPRESSION,n.footing)
        if (ratio>1) { over.push({ratio,n}); worst=Math.max(worst,ratio) }
      }
      for (const bond of n.bonds) {
        if (bond.a!==n || !carries(n,bond.b)) continue
        const flow=(bond.b.phi-n.phi)*bond.stiffness
        bond.ratio=Math.max(Math.abs(flow)/Math.max(1e-6,bond.capacity(flow*bond.sign>=0)),
          bond.moment/Math.max(1e-6,bond.lever))
        if (bond.ratio>1) { over.push({ratio:bond.ratio,bond}); worst=Math.max(worst,bond.ratio) }
      }
    }
    if (!over.length) {
      if (!settled) this.dirty.add(nodes[0])
      return
    }
    over.sort((a,b)=>b.ratio-a.ratio || (a.bond?.a.id ?? a.n.id)-(b.bond?.a.id ?? b.n.id))
    const limit=Math.max(6,Math.ceil(nodes.length*.05))
    for (let k=0; k<over.length && k<limit; k++) {
      const {ratio,bond,n}=over[k]
      if (ratio<worst*.55) break
      if (n) { n.loose=true; this.dirty.add(n) }
      else {
        this.world.cracked(bond)
        this.break(bond)
      }
    }
  }
}

export { solver, everyBond, unlink, hash }
