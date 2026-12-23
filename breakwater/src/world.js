import { hinge, isTree, turnTree } from './topple.js'
import { M, foliage, density, paintedMetal } from './materials.js'
import { Rubble } from './rubble.js'
import { Structure, RUBBLE, solver, everyBond, unlink, strength, hash } from './structure.js'
import { DebrisSpace, STEP, BLEND, MAX_BODIES, rotate, unrotate } from './rigid.js'
import { WIDTH, DEPTH as LENGTH, QUAY } from './geography.js'

export const HEIGHT = 160, SCALE = 8, CHUNK = 32
export const SIZE = WIDTH*SCALE, DEPTH = LENGTH*SCALE, PORT = QUAY*SCALE
export const GRAVITY = 10
const HALF = 0.5 / SCALE, MAX_CHIPS = 640
const CONTACT = STEP/BLEND, TICK = 1/90
// Voxel radii and chip budgets. A pulse can remove thousands of cells
// without allocating a render particle or separate support test per cell.
const radii = {0:3.9, 1:2.15, 2:10.3, 3:1.15, 5:15, 6:8.75, 8:.98, 9:18}
const chips = {0:50, 1:12, 2:100, 3:2, 5:128, 6:48, 8:3, 9:144}
export const sheet = new Set([M.Tin,M.Iron,M.Steel,M.Roof,M.Blue,...paintedMetal])
export const unpowered=id=>id===M.Glow ? M.Glass : id===M.Lamp || id===M.Tail ? M.Tin : id===M.Ember ? M.Char : id
const flexible = new Set(foliage)
// Share of its strength that a block keeps under a blow, cells ground up in
// one step, and room left for pieces that break off later.
const CRUSH = 1.4, GRIND = 9000, SPARE = 120
// How much more a joint takes in a blow than at rest, and the usual number of
// blocks in a lump that breaks out of a wall.
const TOUGH = 2.2, LUMP = 18
// Quality of one joint, from bad mortar to a sound weld.
const grade=({a,b})=>.5+(hash(a.id*769+b.id)%1000)/1000

// The field uses integer cell addresses. Picking, player motion and the
// transient bodies all use metres. The immutable quay sits below row zero.
export class World {
  constructor(width = SIZE,depth = DEPTH) {
    this.width = width
    this.depth = depth
    this.plane = width * depth
    this.columns = width / CHUNK
    this.rows = depth / CHUNK
    this.layer = this.columns * this.rows
    this.chunkCount = this.layer * HEIGHT / CHUNK
    this.data = new Uint8Array(this.plane * HEIGHT)
    // The block label of every analysed cell. 255 marks loose rubble.
    this.marks = new Uint8Array(this.data.length)
    this.dirty = new Set(Array.from({ length:this.chunkCount }, (_,i) => i))
    // Counts the edits of a tile, so mesh workers only receive what changed.
    this.version = new Uint32Array(this.chunkCount)
    this.structure = new Structure(this)
    this.rubble = new Rubble(this)
    this.edits = new Set()
  }

  inside(x,y,z) {
    return x >= 0 && x < this.width && y >= 0 && y < HEIGHT && z >= 0 && z < this.depth
  }
  // Keep the grid rectangular so rays can cross the inlet. Only the two
  // actual quays support players, vehicles and settled rubble.
  onLand(x,z,margin=0) {
    if (this.site) return this.site.contains(x,z,margin)
    return x>=margin && z>=margin && x<=this.width/SCALE-margin && z<=this.depth/SCALE-margin
  }
  index(x,y,z) { return x + z*this.width + y*this.plane }
  chunk(x,y,z) { return (x >> 5) + (z >> 5)*this.columns + (y >> 5)*this.layer }

  particles = []
  trees = []
  nibbled = []
  ground = []
  sites = []
  seed = 7463
  remainder = 0
  beat = 0
  space = null

  // Everything that has come loose, in the order in which it broke off.
  get clusters() { return this.space ? this.space.bodies : [] }
  get busy() {
    return !!(this.structure.dirty.size || this.structure.singed.size || this.ground.length || this.rubble.pending || this.clusters.some(b=>!b.asleep))
  }

  // Footprints of the finished buildings, for the chart and the checks.
  building(x,y,z,w,h,d) { this.sites.push({x,y,z,w,h,d}) }

  resetStructure() {
    this.marks.fill(0)
    this.remainder = this.beat = 0
    this.space = null
    this.nibbled.length = this.ground.length = this.trees.length = this.particles.length = 0
    this.felling = null
    this.structure.reset()
    this.rubble = new Rubble(this)
  }

  // Take in the frame of every building while it is whole. Left for the first
  // blow, a large one would hold up that frame for a tenth of a second.
  survey() {
    const {data,marks,width,depth,plane,structure}=this, height=data.length/plane
    for (const s of this.sites) {
      const y1=Math.min(height,s.y+s.h), z1=Math.min(depth,s.z+s.d), x1=Math.min(width,s.x+s.w)
      for (let y=s.y+4; y<y1; y+=8) for (let z=Math.max(0,s.z); z<z1; z+=6) for (let x=Math.max(0,s.x); x<x1; x+=6) {
        const i=this.index(x,y,z)
        if (data[i] && !marks[i]) structure.grow(i)
      }
    }
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  get(x,y,z) {
    if(y<0) return this.earth?.get(x,y,z) ?? 0
    return this.inside(x,y,z) ? this.data[this.index(x,y,z)] : 0
  }

  // What stops a player or a car: the city itself and pieces at rest.
  solid(x,y,z) {
    return this.get(x,y,z) || (this.space?.ghosts.size && y>=0 && this.inside(x,y,z) &&
      this.space.ghosts.has(this.index(x,y,z)) ? 1 : 0)
  }

  invalidate(key) { this.dirty.add(key) }

  set(x,y,z,id) {
    if(y<0) {
      // Weigh what stands here while it still has all of its footing.
      if(y===-1 && !id && this.original && this.inside(x,0,z)) this.structure.prepare([this.index(x,0,z)])
      this.earth?.set(x,y,z,id)
      this.space?.touch(x,y,z,id)
      return
    }
    if (!this.inside(x,y,z)) return
    const i = this.index(x,y,z)
    if (this.data[i] === id) return
    // A door or a fire changed a cell that is part of an analysed block.
    if (this.marks[i]===RUBBLE) this.marks[i]=0
    else if (this.marks[i] && !id) {
      const node=this.structure.at(i)
      if (node) this.structure.stale.add(node)
    }
    this.put(i,x,y,z,id)
  }

  put(i,x,y,z,id) {
    const chunk=this.chunk(x,y,z)
    if(this.original && !this.edits.has(chunk)) this.remember(chunk)
    this.data[i] = id
    this.version[chunk]++
    this.space?.touch(x,y,z,id)
    if(y===0 && this.earth?.open.has(i)) this.earth.dirty.add(chunk)
    this.edits.add(chunk)
    this.invalidate(chunk)
    // Faces of adjacent chunks can become exposed by a single edit.
    if (!(x & 31) && x) this.invalidate(this.chunk(x-1,y,z))
    if ((x & 31) === 31 && x+1 < this.width) this.invalidate(this.chunk(x+1,y,z))
    if (!(y & 31) && y) this.invalidate(this.chunk(x,y-1,z))
    if ((y & 31) === 31 && y+1 < HEIGHT) this.invalidate(this.chunk(x,y+1,z))
    if (!(z & 31) && z) this.invalidate(this.chunk(x,y,z-1))
    if ((z & 31) === 31 && z+1 < this.depth) this.invalidate(this.chunk(x,y,z+1))
  }

  // The city is sparse. Preserve each 32³ tile only on its first edit
  // rather than duplicating all 212 million cells when starting a session.
  track() {
    this.earth?.track()
    this.original=new Map()
    // Keep the build-time write set, so loading a map needn't scan the
    // empty sky. Rubble can still enter these chunks after the first frame.
    this.built=this.edits
    this.edits=new Set()
  }
  rowsOf(k,visit) {
    const x0=k%this.columns*CHUNK, z0=Math.floor(k/this.columns)%this.rows*CHUNK
    const y0=Math.floor(k/this.layer)*CHUNK
    let dest=0
    for(let y=y0;y<y0+CHUNK;y++) for(let z=z0;z<z0+CHUNK;z++) {
      visit(this.index(x0,y,z),dest,x0,y,z)
      dest+=CHUNK
    }
  }
  remember(k) {
    const saved=new Uint8Array(CHUNK**3)
    this.rowsOf(k,(i,offset)=>saved.set(this.data.subarray(i,i+CHUNK),offset))
    this.original.set(k,saved)
  }
  restore() {
    this.earth?.restore()
    for(const [k,saved] of this.original) this.rowsOf(k,(i,offset,x,y,z)=>{
      for(let dx=0;dx<CHUNK;dx++) if(this.data[i+dx]!==saved[offset+dx]) {
        this.set(x+dx,y,z,saved[offset+dx])
      }
    })
    this.original.clear()
    this.edits.clear()
  }

  box(x,y,z,w,h,d,id) {
    if(y<0) this.earth?.box(x,y,z,w,h,d,id)
    const endX = Math.min(x+w,this.width), endY = Math.min(y+h,HEIGHT), endZ = Math.min(z+d,this.depth)
    x = Math.max(x,0)
    y = Math.max(y,0)
    z = Math.max(z,0)
    if (endX <= x || endY <= y || endZ <= z) return
    for (let j = Math.max(y-1,0) >> 5; j <= (Math.min(endY,HEIGHT-1) >> 5); j++)
      for (let k = Math.max(z-1,0) >> 5; k <= (Math.min(endZ,this.depth-1) >> 5); k++)
        for (let i = Math.max(x-1,0) >> 5; i <= (Math.min(endX,this.width-1) >> 5); i++) {
          const key=i+k*this.columns+j*this.layer
          if(this.original && !this.edits.has(key)) this.remember(key)
          this.edits.add(key)
          this.version[key]++
          this.invalidate(key)
        }
    for (let j = y; j < endY; j++) for (let k = z; k < endZ; k++) {
      this.data.fill(id, this.index(x,j,k), this.index(endX,j,k))
    }
  }

  // Clip against the world first, so rays from above a roof work too.
  ray(origin,dir,maxMetres = Infinity) {
    return trace(this,origin,dir,maxMetres,HEIGHT)
  }

  hit(hit,tool = 0,dir) {
    const radius = radii[tool]
    if (!hit || hit.id===M.Bedrock || !radius) return 0
    // Clip a single swept cylinder to the field. Its axis follows the
    // sightline even on glancing hits. Lower a horizontal bore from eye
    // height towards the waist so the player can walk into the opening.
    const depth = tool===6 ? 4*SCALE : tool===8 ? 2 : 0
    const [ax,ay,az] = depth ? dir ?? hit.normal.map(n=>-n) : [0,0,0]
    const centre = hit.point.map((v,i) => Math.floor(v*SCALE - hit.normal[i]*.55))
    if (tool===6) {
      centre[0] += 5*ay*ax
      centre[1] -= 5*(1-ay*ay)
      centre[2] += 5*ay*az
    }
    const [cx,cy,cz] = centre
    const extent = Math.ceil(radius * (tool<5 ? 1.45 : 1))
    const lo = [ax,ay,az].map((v,i)=>Math.floor(centre[i]+Math.min(0,v*depth))-extent)
    const hi = [ax,ay,az].map((v,i)=>Math.ceil(centre[i]+Math.max(0,v*depth))+extent)
    const cut = [], samples = [], bases=[], reach2=tool>=5 ? radius*radius : 0
    let removed=0
    const limit = chips[tool]
    for (let y = Math.max(this.earth ? 1-this.earth.depth : 0,lo[1]); y <= Math.min(HEIGHT-1,hi[1]); y++)
      for (let z = Math.max(0,lo[2]); z <= Math.min(this.depth-1,hi[2]); z++)
        for (let x = Math.max(0,lo[0]); x <= Math.min(this.width-1,hi[0]); x++) {
          const dx=x-cx, dy=y-cy, dz=z-cz, t=dx*ax+dy*ay+dz*az
          if (depth && (t<-.5 || t>=depth-.5)) continue
          const r2 = dx*dx+dy*dy+dz*dz-t*t
          if (reach2 && r2>reach2) continue
          const i = this.index(x,y,z), id = this.get(x,y,z)
          if (y<0 && (this.earth.locked(x,y,z) || (tool===1 && [M.Stone,M.Shale,M.Concrete,M.Gravel].includes(id)))) continue
          if (!id || (tool===3 && !sheet.has(id))) continue
          // Glass shatters past the cut, timber splits more readily than steel.
          const glass = tool<5 && (id === M.Glass || id === M.Glow)
          const hard = id === M.Steel || id === M.Iron || paintedMetal.includes(id) || id === M.Concrete || id === M.Stone || id === M.Shale
          const reach = radius * (glass ? 1.45 : hard && tool === 0 ? 0.62 : 1)
          if (r2 > reach*reach || (!depth && r2 > .62*reach*reach && r2 > reach*reach*(.62+this.random()*.38))) continue
          removed++
          if(y>=0) cut.push(i)
          else {
            this.set(x,y,z,0)
            if(y===-1 && this.data[i+this.plane]) bases.push(i+this.plane)
          }
          // Reservoir sampling keeps fragments from just the bottom row
          // from consuming the entire particle budget of a large cut.
          const slot = samples.length < limit ? samples.length : Math.floor(this.random()*removed)
          if (slot < limit) samples[slot] = [x,y,z,id]
        }
    for (const cell of samples) this.chip(...cell,hit.normal,tool===5 || tool===9 ? 6 : tool===2 ? 5 : 3)
    this.felling = hit.normal
    this.cut(cut)
    if (bases.length) this.structure.undermine(bases)
    if (tool===9) this.shove(hit.point,radius/SCALE+1.6,7)
    return removed
  }

  // Remove cells from the standing city. The blocks they belong to are
  // labelled first, so every joint knows what it carried before the cut.
  // A `calm` cut is one of many small ones and can wait for the next wave.
  cut(cells,calm=false) {
    if (!cells.length) return
    const {structure,marks,data,width,plane}=this, touched=new Set()
    structure.prepare(cells)
    for (const i of cells) {
      if (!data[i]) continue
      const x=i%width, node=structure.at(i)
      if (node) touched.add(node)
      marks[i]=0
      this.put(i,x,Math.floor(i/plane),(i%plane-x)/width,0)
    }
    for (const i of cells) this.rubble.disturb(i,1/TICK)
    structure.rebuild(touched,calm)
  }

  // Recolour burning cells in place. Char holds a fraction of its old load.
  scorch(cells,id) {
    const {structure,marks}=this, touched=new Set()
    for (const [x,y,z] of cells) {
      if (y<0) { this.set(x,y,z,id); continue }
      const i=this.index(x,y,z)
      if (!this.data[i]) continue
      this.put(i,x,y,z,id)
      const node=marks[i] && structure.at(i)
      if (node) touched.add(node)
    }
    structure.weaken(touched)
  }

  // Every tool reaches loose pieces before the wall behind them.
  debrisRay(eye,dir,range) {
    const hit=this.space?.ray(eye,dir,range)
    return hit && !hit.body.grip ? hit : null
  }

  // The settled piece that occupies a cell.
  loose(x,y,z) {
    const ghosts=this.space?.ghosts
    return ghosts?.size && this.inside(x,y,z) ? ghosts.get(this.index(x,y,z)) ?? null : null
  }

  // A door leaf that stopped in a new place hangs on the wall around it.
  adopt(cells) {
    const {marks,data,plane,width}=this
    for (const i of cells) {
      if (!data[i] || marks[i]) continue
      for (const j of [i-1,i+1,i-width,i+width,i-plane,i+plane]) {
        if (!data[j] || !marks[j] || marks[j]===RUBBLE) continue
        this.structure.grow(i)
        break
      }
    }
  }

  // Lift a connected piece of a wall or a settled pile. Never fuse nearby
  // disconnected objects.
  detach(hit) {
    if (this.clusters.length>=MAX_BODIES) return
    const [cx,cy,cz]=hit.point.map((v,i)=>Math.floor(v*SCALE-hit.normal[i]*.01))
    const cut = [], seen=new Set()
    const visit=(x,y,z)=>{
      if (!this.inside(x,y,z) || (x-cx)**2+(y-cy)**2+(z-cz)**2>25) return
      const i=this.index(x,y,z)
      if (!this.data[i] || seen.has(i)) return
      seen.add(i)
      cut.push(i)
    }
    visit(cx,cy,cz)
    for (const i of cut) {
      const x=i%this.width, y=Math.floor(i/this.plane), z=Math.floor(i%this.plane/this.width)
      visit(x-1,y,z); visit(x+1,y,z)
      visit(x,y-1,z); visit(x,y+1,z)
      visit(x,y,z-1); visit(x,y,z+1)
    }
    if (cut.length<5) return
    const ids=cut.map(i=>this.data[i])
    this.cut(cut)
    return this.free([this.block(cut,ids)])
  }

  chip(x,y,z,id,normal,force) {
    if (this.particles.length >= MAX_CHIPS) this.particles.shift()
    const size = (0.25 + 0.72*this.random()) / SCALE
    this.particles.push({
      x: (x+0.5)/SCALE, y: (y+0.5)/SCALE, z: (z+0.5)/SCALE, id, size,
      vx: (this.random()-0.5+normal[0]*0.55)*force,
      vy: (this.random()+normal[1]*0.4)*force,
      vz: (this.random()-0.5+normal[2]*0.55)*force,
      rx: 0, ry: 0, rz: 0, spin: this.random()*24-12, life: 1.3+this.random()*2.2,
    })
  }

  // ---- pieces ---------------------------------------------------------------

  block(cells,ids) {
    const node=this.structure.add(-1)
    node.cells=cells
    node.ids=Uint8Array.from(ids)
    this.structure.weigh(node)
    return node
  }

  free(nodes,parent=null) {
    this.space??=new DebrisSpace(this)
    const body=this.space.spawn(nodes,parent)
    this.space.embody(body)
    return body
  }

  // The structure solver found blocks with no path to the ground.
  fall(nodes) {
    const {structure,data,marks,plane,width}=this
    let count=0, top=0
    for (const n of nodes) count+=n.cells.length
    const all=[]
    if (count<=10000) for (const n of nodes) for (const i of n.cells) all.push(i)
    const tree=isTree(all,data)
    const tops=[]
    if (!tree) this.fire?.carry(nodes)
    for (const n of nodes) {
      n.ids=new Uint8Array(n.cells.length)
      structure.lift(n)
      n.cells.forEach((i,k)=>{
        // Most of the glow dies when the timber breaks.
        n.ids[k]=data[i]===M.Ember && hash(i)%10<7 ? M.Char : data[i]
        marks[i]=0
        const x=i%width, y=Math.floor(i/plane)
        this.put(i,x,y,(i%plane-x)/width,0)
        if (marks[i+plane]===RUBBLE) tops.push(i)
        top=Math.max(top,y)
      })
    }
    for (const i of tops) this.rubble.disturb(i,1/TICK)
    if (count<5) return this.crumble(nodes)
    if (tree) return this.fell(nodes,all)
    const body=this.free(nodes)
    this.onFracture?.([body.x,body.y,body.z],nodes[0].ids[0],Math.min(count,6000),false)
  }

  crumble(nodes) {
    for (const n of nodes) n.cells.forEach((i,k)=>{
      const x=i%this.width
      this.chip(x,Math.floor(i/this.plane),(i%this.plane-x)/this.width,n.ids[k],[0,-.4,0],2)
    })
    this.structure.retire(nodes)
  }

  // Shave the two faces of a broken joint, so cracks are visible on a
  // building that still stands and no two pieces fit back together.
  cracked(bond) {
    const {width,plane,marks}=this, {a,b}=bond
    const [from,to]=a.cells.length<b.cells.length ? [a,b] : [b,a]
    if (from.body || to.body) return
    let sample=-1, n=0
    for (const i of from.cells) for (const j of [i-1,i+1,i-width,i+width,i-plane,i+plane]) {
      if (!marks[j] || !this.data[j] || this.structure.at(j)!==to) continue
      if (hash(i)%100<46) this.nibbled.push(i)
      if (hash(j)%100<26) this.nibbled.push(j)
      sample=i
      n++
      break
    }
    if (sample>=0) this.onCrack?.([(sample%width+.5)/SCALE,(Math.floor(sample/plane)+.5)/SCALE,
      (Math.floor(sample%plane/width)+.5)/SCALE],this.data[sample],n)
  }

  erode() {
    const cells=[...new Set(this.nibbled)]
    this.nibbled.length=0
    for (let k=0; k<cells.length; k++) {
      const i=cells[k], id=this.data[i], x=i%this.width
      if (id && k%5===0) this.chip(x,Math.floor(i/this.plane),(i%this.plane-x)/this.width,id,[0,.2,0],2.4)
    }
    this.cut(cells)
  }

  // Load at which a block is ground up instead of being pushed away.
  hardness(node) {
    if (node.solid===node.revision) return node.hard
    let sum=0
    const ids=node.ids
    for (let k=0; k<node.cells.length; k++) sum+=strength[ids ? ids[k] : this.data[node.cells[k]]]
    node.solid=node.revision
    return node.hard=210*sum/node.cells.length*Math.cbrt(node.cells.length)**2
  }

  // Impulse that a block takes up while it is crushed flat.
  resistance(b,n) {
    return this.hardness(n)*CRUSH*GRAVITY*Math.cbrt(n.cells.length)/SCALE/Math.max(1.5,Math.hypot(b.pvx,b.pvy,b.pvz))
  }

  landed({ids,body},speed,x,y,z) {
    if ((body.sounded??-1)>=body.age-.3) return
    body.sounded=body.age
    // The first point of a wide contact reports only a part of the blow.
    this.onImpact?.([x,y,z],ids[0],Math.min(9000,body.count),false,Math.max(speed,Math.abs(body.pvy ?? 0)))
  }

  // The solid cell at a contact point, or -1 below the city.
  under(x,y,z) {
    const a=Math.floor(x*SCALE), b=Math.floor(y*SCALE), c=Math.floor(z*SCALE)
    if (b<0 || !this.inside(a,b,c)) return -1
    const i=this.index(a,b,c)
    if (this.data[i]) return i
    for (const [dx,dy,dz] of [[0,-1,0],[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]])
      if (b+dy>=0 && this.get(a+dx,b+dy,c+dz)) return this.index(a+dx,b+dy,c+dz)
    return -1
  }

  // A falling piece met the standing city. Rest weight is passed on to the
  // stress solver. A blow also cracks the joints around the point it hit.
  struck({J,node:piece,speed,x,y,z}) {
    const force=J/(CONTACT*GRAVITY), body=piece.body
    if (speed>1.3) this.landed(piece,speed,x,y,z)
    const i=this.under(x,y,z)
    if (i<0 || this.marks[i]===RUBBLE) return
    const a=i%this.width, b=Math.floor(i/this.plane), c=(i%this.plane-a)/this.width
    if (!this.marks[i] && force>500) this.structure.grow(i)
    const node=this.structure.at(i)
    if (!node) return
    this.structure.bear(node,J)
    if (force<420 || speed<=0) return
    const ratio=force/this.hardness(node)
    let holding=true, wave=[node], load=force
    for (let ring=0; ring<4 && wave.length; ring++) {
      const next=[]
      for (const n of wave) for (const bond of n.bonds.slice()) {
        if (load/wave.length/Math.max(1,n.bonds.length*.6)<bond.capacity(false)) continue
        this.cracked(bond)
        this.structure.break(bond)
        next.push(bond.other(n))
        holding=false
      }
      wave=next
      load*=.5
    }
    if (ratio>.7) {
      const r=Math.min(6,1.2+2*Math.cbrt(ratio)), dent=[]
      for (let v=b-Math.ceil(r); v<=b+1; v++) for (let w=c-Math.ceil(r); w<=c+r; w++) for (let u=a-Math.ceil(r); u<=a+r; u++) {
        if (v<0 || !this.get(u,v,w)) continue
        const j=this.index(u,v,w)
        if ((u-a)**2+(v-b)**2+(w-c)**2>r*r*(.7+(hash(j)%30)/100)) continue
        dent.push(j)
        if (dent.length%14===1) this.chip(u,v,w,this.data[j],[0,1,0],3)
      }
      this.onFracture?.([x,y,z],this.data[i],dent.length,false)
      this.cut(dent)
      holding=false
    }
    if (!holding) {
      this.structure.wait=0
      body.pierce=Math.max(body.pierce??0,.55)
    }
  }

  // ---- stress inside moving pieces ------------------------------------------

  shatter() {
    const {space}=this
    let work=0
    for (const b of space.bodies.slice()) {
      if (b.gone || !b.phys || b.asleep) continue
      if (b.pierce) {
        const k=b.pierce
        b.pierce=0
        this.keepMoving(b,k)
      }
      if (!b.pressed.size) continue
      const crushed=[]
      let peak=0, struck=null, blow=0, taken=0
      for (const n of b.pressed) {
        const f=Math.sqrt(n.fx*n.fx+n.fy*n.fy+n.fz*n.fz)
        if (f>peak) { peak=f; struck=n }
        if (f>1e-6 && !b.grip) {
          const ratio=f/(this.hardness(n)*CRUSH*GRAVITY*CONTACT), held=ratio>1 ? Math.min(f,this.resistance(b,n)) : f
          if (ratio>1) crushed.push({n,ratio,x:n.fx/f*held,y:n.fy/f*held,z:n.fz/f*held})
          blow+=f
          taken+=held
        }
      }
      if (crushed.length) {
        crushed.sort((p,q)=>q.ratio-p.ratio || p.n.id-q.n.id)
        if (this.crush(b,crushed,blow,taken)) continue
      }
      let X=0,Y=0,Z=0
      for (const n of b.pressed) {
        n.gx+=(n.fx/STEP-n.gx)*BLEND; n.gy+=(n.fy/STEP-n.gy)*BLEND; n.gz+=(n.fz/STEP-n.gz)*BLEND
        n.fx=n.fy=n.fz=0
        if (Math.abs(n.gx)+Math.abs(n.gy)+Math.abs(n.gz)<n.mass*.2) {
          n.gx=n.gy=n.gz=0
          b.pressed.delete(n)
        }
        X+=n.gx; Y+=n.gy; Z+=n.gz
      }
      if (b.grip || !struck || b.nodes.length<2) continue
      const force=Math.sqrt(X*X+Y*Y+Z*Z)
      if (force<1.35*b.mass*GRAVITY && (b.calm-=1)>0) continue
      if (work>4500) continue
      work+=b.nodes.length
      b.calm=14
      if (this.strain(b,X,Y,Z,force)) this.split(b,struck,.8)
    }
    this.pulverize()
  }

  // Blocks that took more than they can bear give way at once. They hand up
  // only the load they could carry, so the rest of the building comes down on
  // the next row with most of its speed. True when nothing is left of `b`.
  crush(b,crushed,blow,taken) {
    const {space}=this
    if (b.nodes.length===1) {
      this.burst(b,b.nodes[0],crushed[0].ratio)
      return true
    }
    // The solver stopped the piece at the first few points that touched. Move
    // it on by hand, together with every block that now meets the ground.
    let keep=1-taken/blow
    const fall=[b.pvx,b.pvy-GRAVITY*STEP,b.pvz], known=new Set(crushed.map(c=>c.n))
    const total=crushed.reduce((s,c)=>[s[0]+c.x,s[1]+c.y,s[2]+c.z],[0,0,0]), size=Math.hypot(...total) || 1
    for (const n of space.meets(b,fall.map(v=>v*keep*STEP))) {
      if (known.has(n)) continue
      const held=this.resistance(b,n)
      if (taken+held>blow) break
      taken+=held
      crushed.push({n,ratio:2+hash(n.id)%300/100,x:total[0]/size*held,y:total[1]/size*held,z:total[2]/size*held})
    }
    keep=1-taken/blow
    this.keepMoving(b,keep)
    b.x=b.sx+b.vx*STEP; b.y=b.sy+b.vy*STEP; b.z=b.sz+b.vz*STEP
    const pose={x:b.x,y:b.y,z:b.z,q:b.q.slice(),ox:b.ox,oy:b.oy,oz:b.oz,pvy:b.pvy,age:b.age,
      vx:b.vx,vy:b.vy,vz:b.vz,wx:b.wx,wy:b.wy,wz:b.wz}
    const lost=new Set(crushed.map(c=>c.n))
    for (const {n,ratio,x,y,z} of crushed) {
      const held=n.bonds.filter(bond=>!lost.has(bond.other(n)))
      for (const bond of held) {
        const next=bond.other(n), share=1/held.length
        next.fx+=x*share; next.fy+=y*share; next.fz+=z*share
        b.pressed.add(next)
      }
      this.ground.push({node:n,ratio,pose})
    }
    for (const n of lost) {
      for (const bond of n.bonds.slice()) unlink(bond)
      b.pressed.delete(n)
      n.body=null
      this.structure.nodes[n.id]=undefined
    }
    b.nodes=b.nodes.filter(n=>!lost.has(n))
    if (!b.nodes.length) { space.remove(b); return true }
    this.split(b,null,0,lost)
    return false
  }

  // Crushed blocks turn into rubble over the next few steps. Fifty of them in
  // one step would cost more time than the whole collapse has.
  pulverize() {
    let cells=0, k=0
    for (; k<this.ground.length && cells<GRIND; k++) {
      const {node,ratio,pose}=this.ground[k]
      cells+=node.cells.length
      this.powder(pose,node,ratio)
    }
    this.ground.splice(0,k)
  }

  // The impact decelerates the whole piece. Each block needs its share of
  // the contact force, and the joints on the way have to carry it.
  strain(b,X,Y,Z,force) {
    if (force<1e-3) return false
    const ux=X/force, uy=Y/force, uz=Z/force, pull=force/b.mass/GRAVITY
    const upright=Math.abs(unrotate(b.q,[ux,uy,uz])[1])
    for (const n of b.nodes) n.phi=0
    solver.run(b.nodes,everyBond,n=>n.mass*pull-(n.gx*ux+n.gy*uy+n.gz*uz)/GRAVITY,70,true)
    const over=[]
    let worst=0
    for (const n of b.nodes) for (const bond of n.bonds) {
      if (bond.a!==n) continue
      const flow=Math.abs(bond.b.phi-n.phi)*bond.stiffness, area=bond.up+bond.side
      const hold=Math.max(bond.su*(27+90*upright)+bond.ss*(27+55*(1-upright)),bond.proven*area*(.4+.6*upright))
      const ratio=bond.ratio=flow/hold/grade(bond)/TOUGH
      if (ratio>1) { over.push({ratio,bond}); worst=Math.max(worst,ratio) }
    }
    if (!over.length) return false
    if (pull>2.2 && b.nodes.length>5 && over.length>b.nodes.length*.08) return this.cleave(b,pull)
    over.sort((p,q)=>q.ratio-p.ratio || p.bond.a.id-q.bond.a.id || p.bond.b.id-q.bond.b.id)
    const limit=Math.max(3,Math.ceil(b.nodes.length*.07))
    for (let k=0; k<over.length && k<limit && over[k].ratio>=worst*.5; k++) unlink(over[k].bond)
    return true
  }

  // A hard landing overloads most joints at the same time, but a wall does not
  // turn into single bricks. Cracks relieve what lies between them. Lumps grow
  // from scattered blocks across sound joints first, and they part where the
  // weak ones are left over.
  cleave(b,pull) {
    const {nodes}=b, stamp=++this.structure.stamp
    const room=Math.max(0,MAX_BODIES+20-this.space.bodies.length)
    const count=Math.min(Math.ceil(nodes.length/Math.max(LUMP,80/pull)),2+(room>>1))
    if (count<2) return false
    // Most lumps start near the blow. Farther up the wall holds together better.
    const heap=[], reach=[...b.pressed]
    for (const n of nodes) n.depth=-1
    for (const n of reach) n.depth=0
    for (let k=0; k<reach.length; k++) for (const bond of reach[k].bonds) {
      const next=bond.other(reach[k])
      if (next.depth<0) { next.depth=reach[k].depth+1; reach.push(next) }
    }
    for (const n of nodes) n.draw=(1+hash(n.id*31+stamp)%1000)*(1+.6*n.depth)
    const seeds=nodes.slice().sort((p,q)=>p.draw-q.draw || p.id-q.id).slice(0,count)
    const before=(p,q)=>p.cost<q.cost || p.cost===q.cost && p.n.id<q.n.id
    const push=item=>{
      let k=heap.push(item)-1
      for (; k && before(item,heap[k-1>>1]); k=k-1>>1) heap[k]=heap[k-1>>1]
      heap[k]=item
    }
    const pop=()=>{
      const top=heap[0], last=heap.pop()
      if (!heap.length) return top
      let k=0
      for (;;) {
        let c=2*k+1
        if (c>=heap.length) break
        if (c+1<heap.length && before(heap[c+1],heap[c])) c++
        if (!before(heap[c],last)) break
        heap[k]=heap[c]
        k=c
      }
      heap[k]=last
      return top
    }
    seeds.forEach((n,lump)=>push({n,lump,cost:0}))
    while (heap.length) {
      const {n,lump,cost}=pop()
      if (n.visit===stamp) continue
      n.visit=stamp
      n.lump=lump
      for (const bond of n.bonds) {
        const next=bond.other(n)
        if (next.visit!==stamp) push({n:next,lump,cost:cost+.2+Math.min(6,bond.ratio)})
      }
    }
    let cut=false
    for (const n of nodes) for (const bond of n.bonds.slice()) {
      if (bond.a!==n || bond.a.lump===bond.b.lump || bond.ratio<.3) continue
      unlink(bond)
      cut=true
    }
    return cut
  }

  // Pieces that were not hit themselves keep the speed they had. Crushing
  // the front of a falling wall takes only part of its momentum.
  keepMoving(b,k) {
    b.vx+=(b.pvx-b.vx)*k; b.vy+=(b.pvy-GRAVITY*STEP-b.vy)*k; b.vz+=(b.pvz-b.vz)*k
    b.phys.velocity.set(b.vx,b.vy,b.vz)
  }

  split(b,struck,keep,crushed=null) {
    const stamp=++this.structure.stamp, groups=[]
    for (const seed of b.nodes) {
      if (seed.visit===stamp) continue
      seed.visit=stamp
      const group=[seed]
      for (let k=0; k<group.length; k++) for (const bond of group[k].bonds) {
        const n=bond.other(group[k])
        if (n.visit===stamp) continue
        n.visit=stamp
        group.push(n)
      }
      groups.push(group)
    }
    if (groups.length<2 && !crushed) return
    let main=0
    groups.forEach((g,k)=>{ if (g.length>groups[main].length) main=k })
    const {space}=this, B=space.physics.bodies, C=space.physics.colliders
    const lost=new Set()
    if (crushed) for (const n of crushed) lost.add(n.id+1)
    groups.forEach((g,k)=>{ if (k!==main) for (const n of g) lost.add(n.id+1) })
    b.revision++
    b.nodes=groups[main]
    for (const n of b.pressed) if (lost.has(n.id+1)) b.pressed.delete(n)
    const fresh=[]
    groups.forEach((g,k)=>{
      if (k===main) return
      const child=space.spawn(g,b)
      child.pvx=b.pvx; child.pvy=b.pvy; child.pvz=b.pvz
      child.age=b.age
      fresh.push(child)
    })
    if (lost.size>b.nodes.length*.4) {
      const v=[b.vx,b.vy,b.vz,b.wx,b.wy,b.wz]
      b.phys.remove()
      let mass=0
      for (const n of b.nodes) mass+=n.mass
      b.mass=mass
      ;[b.vx,b.vy,b.vz,b.wx,b.wy,b.wz]=v
      space.embody(b)
    } else {
      const gone=[]
      for (let c=B.colliderHead[b.phys.slot]; c>=0; c=C.next[c]) if (lost.has(C.userData[c])) gone.push(C.handle[c])
      b.phys.removeColliders(gone,[b.x,b.y,b.z])
      b.mass=b.phys.mass
    }
    for (const child of fresh) space.embody(child)
    for (const piece of [b,...fresh]) if (keep && !piece.nodes.includes(struck)) this.keepMoving(piece,keep)
    const at=fresh[0]
    if (at) this.onCrack?.([at.x,at.y,at.z],at.nodes[0].ids[0],lost.size*30)
    this.thin()
  }

  burst(b,node,ratio) {
    this.powder(b,node,ratio)
    this.discard(b)
  }

  // Grind a block: bigger parts fly on as shards, the rest pours down. `b` is
  // the piece it belonged to, or the pose that piece had at that moment.
  powder(b,node,ratio) {
    const {space,width,plane}=this, n=node.cells.length, id=node.ids[0]
    let x=0, y=0, z=0, count=0
    this.space.cells(b,(u,v,w,id,_,k)=>{ if (k%16===0) { x+=u; y+=v; z+=w; count++ } },[node])
    this.onFracture?.([x/count,y/count,z/count],id,n,false)
    if (ratio<3.4 && n>=110 && space.bodies.length<MAX_BODIES-SPARE) {
      const groups=new Map(), where=new Map(node.cells.map((i,k)=>[i,k]))
      const keyOf=i=>{ const x=i%width; return space.fine.key(x,Math.floor(i/plane),(i%plane-x)/width) }
      const shards=[], loose=[]
      for (const [start] of where) {
        if (groups.has(start)) continue
        const key=keyOf(start), cells=[start]
        groups.set(start,key)
        for (let k=0; k<cells.length; k++) for (const d of [1,-1,width,-width,plane,-plane]) {
          const j=cells[k]+d
          if (!where.has(j) || groups.has(j) || keyOf(j)!==key) continue
          groups.set(j,key)
          cells.push(j)
        }
        if (cells.length>=26) shards.push(cells)
        else loose.push(...cells)
      }
      if (shards.length>1) {
        for (const cells of shards) {
          const piece=this.block(cells,cells.map(i=>node.ids[where.get(i)]))
          const child=space.spawn([piece],b), kick=.7+.12*Math.min(9,Math.abs(b.pvy??0))
          child.vx+=(this.random()-.5)*2*kick
          child.vy=Math.max(child.vy,(b.pvy??0)*.25)+this.random()*kick*.7
          child.vz+=(this.random()-.5)*2*kick
          child.wx+=(this.random()-.5)*4*kick
          child.wz+=(this.random()-.5)*4*kick
          space.raise(child)
          space.embody(child)
        }
        node.ids=Uint8Array.from(loose,i=>node.ids[where.get(i)])
        node.cells=loose
      }
    }
    this.grind(b,node)
  }

  grind(b,node) {
    if (!node.cells.length) return
    const spread=Math.min(7,1+Math.cbrt(node.cells.length)*.7)
    this.space.cells(b,(x,y,z,id)=>{
      const r=this.random()
      if (r>.36) {
        if (r>.955) this.chip(x*SCALE-.5,y*SCALE-.5,z*SCALE-.5,id,[0,.3,0],3.2)
        return
      }
      this.rubble.add(Math.floor(x*SCALE+(this.random()-.5)*2*spread),Math.floor(y*SCALE),
        Math.floor(z*SCALE+(this.random()-.5)*2*spread),unpowered(id),1/TICK)
    },[node])
  }

  discard(b) {
    this.space.remove(b)
    this.structure.retire(b.nodes)
  }

  // Too many loose pieces: the smallest ones at rest join the rubble in
  // place, and only then the smallest ones in motion are ground up.
  thin() {
    const {space}=this
    let extra=space.bodies.length-MAX_BODIES
    if (extra<=0) return
    const byMass=(a,b)=>a.mass-b.mass || a.id-b.id
    for (const b of space.bodies.filter(b=>b.asleep).sort(byMass).slice(0,extra)) {
      if (!b.gone && b.asleep) this.bake(b)
      extra--
    }
    if (extra<=0) return
    const small=space.bodies.filter(b=>b.nodes.length===1 && !b.grip && !b.hinge).sort(byMass)
    for (const b of small.slice(0,extra)) {
      this.grind(b,b.nodes[0])
      this.discard(b)
    }
  }

  bake(b) {
    const {space,marks}=this
    space.cells(b,(x,y,z,id)=>{
      const a=Math.floor(x*SCALE), c=Math.floor(y*SCALE), d=Math.floor(z*SCALE)
      if (!this.inside(a,c,d) || !this.onLand(x,z)) return
      const i=this.index(a,c,d)
      if (this.data[i] || this.reserved?.(a,c,d)) return
      this.put(i,a,c,d,unpowered(id))
      marks[i]=RUBBLE
    })
    this.discard(b)
  }

  // ---- tools on loose pieces ------------------------------------------------

  shove([x,y,z],radius,speed) {
    for (const b of this.clusters) {
      if (!b.phys || b.grip) continue
      const dx=b.x-x, dy=b.y-y, dz=b.z-z, d=Math.sqrt(dx*dx+dy*dy+dz*dz)
      if (d>radius) continue
      const push=speed*b.mass*(1-d/radius)*Math.min(1,900/b.mass)/Math.max(.3,d)
      b.phys.applyImpulse(dx*push,(dy+.5)*push,dz*push)
    }
  }

  strike(hit,tool,dir) {
    const b=hit.body, radius=radii[tool]
    if (!b || !radius || b.gone) return 0
    const {width,plane}=this, depth=tool===6 ? 32 : tool===8 ? 2 : 0
    const local=unrotate(b.q,[hit.point[0]-b.x,hit.point[1]-b.y,hit.point[2]-b.z])
    const cx=local[0]*SCALE+b.ox-.5, cy=local[1]*SCALE+b.oy-.5, cz=local[2]*SCALE+b.oz-.5
    const axis=depth && dir ? unrotate(b.q,dir) : [0,0,0]
    const away=dir ?? hit.normal.map(v=>-v)
    let removed=0, sample=0
    const nodes=[]
    for (const node of b.nodes) {
      const cells=[], ids=[]
      node.cells.forEach((i,k)=>{
        const x=i%width-cx, y=Math.floor(i/plane)-cy, z=Math.floor(i%plane/width)-cz
        const t=Math.max(0,Math.min(depth,x*axis[0]+y*axis[1]+z*axis[2]))
        const d=(x-t*axis[0])**2+(y-t*axis[1])**2+(z-t*axis[2])**2, id=node.ids[k]
        if (d>radius*radius*(.75+(hash(i)%25)/100) || (tool===3 && !sheet.has(id))) {
          cells.push(i)
          ids.push(id)
          return
        }
        removed++
        if (sample++%Math.ceil(9/Math.sqrt(chips[tool]))===0 && sample<4*chips[tool]) {
          const p=rotate(b.q,[(i%width+.5-b.ox)/SCALE,(Math.floor(i/plane)+.5-b.oy)/SCALE,(Math.floor(i%plane/width)+.5-b.oz)/SCALE])
          this.chip((b.x+p[0])*SCALE-.5,(b.y+p[1])*SCALE-.5,(b.z+p[2])*SCALE-.5,id,hit.normal,3)
        }
      })
      if (cells.length===node.cells.length) nodes.push(node)
      else nodes.push(...this.pare(node,cells,ids))
    }
    if (!removed) return 0
    b.nodes=nodes
    b.revision++
    if (!nodes.length) { this.space.remove(b); return removed }
    this.space.thaw(b)
    for (const n of nodes) n.body=b
    b.mass=nodes.reduce((sum,n)=>sum+n.mass,0)
    b.phys.remove()
    this.space.embody(b)
    this.split(b,null,0)
    const push=Math.min(3.4,60*radius/Math.sqrt(b.mass+200))*Math.min(b.mass,1500)
    b.phys?.applyImpulse(away[0]*push,away[1]*push*.5+push*.12,away[2]*push,hit.point)
    return removed
  }

  // What is left of a block may be several islands. Each one keeps the
  // joints it still touches.
  pare(node,cells,ids) {
    const {width,plane}=this, at=new Map(cells.map((i,k)=>[i,k])), owner=new Map(), parts=[]
    const steps=[1,-1,width,-width,plane,-plane]
    const near=node.bonds.map(bond=>[bond,bond.other(node)])
    for (const bond of node.bonds.slice()) unlink(bond)
    for (const [start] of at) {
      if (owner.has(start)) continue
      const group=[start]
      owner.set(start,null)
      for (let k=0; k<group.length; k++) for (const d of steps) {
        const j=group[k]+d
        if (at.has(j) && !owner.has(j)) { owner.set(j,null); group.push(j) }
      }
      if (group.length<8) continue
      const part=this.block(group,group.map(i=>ids[at.get(i)]))
      part.gx=part.gy=part.gz=part.fx=part.fy=part.fz=0
      for (const i of group) owner.set(i,part)
      parts.push(part)
    }
    for (const [bond,other] of near) {
      const area=bond.up+bond.side, joints=new Map()
      for (const j of other.cells) for (const d of steps) {
        const part=owner.get(j+d)
        if (part) { joints.set(part,(joints.get(part)??0)+1); break }
      }
      for (const [part,n] of joints) this.structure.join(part,other,bond,Math.min(1,n/area))
    }
    this.structure.retire([node])
    return parts
  }

  // ---- trees -------------------------------------------------------------------

  // A felled tree turns about its stump until the crown meets something.
  fell(nodes,cells) {
    this.space??=new DebrisSpace(this)
    const {width,plane}=this, body=this.space.spawn(nodes)
    const voxels=[]
    let lowY=HEIGHT, footX=0, footZ=0, feet=0
    for (const n of nodes) n.cells.forEach((i,k)=>{
      const x=i%width, y=Math.floor(i/plane), z=(i%plane-x)/width, id=n.ids[k]
      voxels.push([(x+.5-body.ox)/SCALE,(y+.5-body.oy)/SCALE,(z+.5-body.oz)/SCALE,id])
      // A hanging branch can reach below the cut. Only woody cells locate
      // the pivot, even when the lowest needle is metres away.
      if (flexible.has(id)) return
      if (y<lowY) { lowY=y; footX=footZ=feet=0 }
      if (y===lowY) { footX+=x; footZ+=z; feet++ }
    })
    const foot=[(footX/feet+.5)/SCALE,(lowY+.5)/SCALE,(footZ/feet+.5)/SCALE]
    body.voxels=voxels
    body.hinge=hinge(body,foot,this.felling ?? [0,0,1],density,GRAVITY)
    this.onFracture?.([body.x,body.y,body.z],nodes[0].ids[0],voxels.length,true)
    if (!body.hinge) this.space.embody(body)
    else this.trees.push(body)
  }

  topple(body,h) {
    const tree=body.hinge, {foot,offset}=tree
    const base=foot[1]+(tree.fall-.5*GRAVITY*h)*h
    if(base>=HALF && !tree.base.some(([x,y,z])=>
      this.get(Math.floor(x*SCALE),Math.floor((base+y)*SCALE),Math.floor(z*SCALE)))) {
      foot[1]=base
      tree.fall-=GRAVITY*h
    } else tree.fall=0
    const next=turnTree(tree,h), arm=rotate(next.q,offset)
    next.x=foot[0]+arm[0]
    next.y=foot[1]+arm[1]
    next.z=foot[2]+arm[2]
    if(this.obstructed(tree.outer,next)) return false
    body.vy=(next.y-body.y)/h
    Object.assign(body,next)
    if(body.vy < -1) this.onFall?.(body)
    return tree.angle<Math.PI*.5
  }

  obstructed(voxels,{x,y,z,q}) {
    for (const v of voxels) {
      const p=rotate(q,v), b=y+p[1]
      if (b<HALF && (!this.earth || b<(1-this.earth.depth)/SCALE)) return true
      const id=this.get(Math.floor((x+p[0])*SCALE),Math.floor(b*SCALE),Math.floor((z+p[2])*SCALE))
      if (id && !flexible.has(id)) return true
    }
    return false
  }

  // The trunk stays where it fell. Compressed boughs fold onto the ground.
  layDown(body) {
    const cells=[]
    for (const n of body.nodes) this.space.cells(body,(x,y,z,id)=>cells.push([Math.floor(x*SCALE),
      Math.max(0,Math.floor(y*SCALE)),Math.floor(z*SCALE),id]),[n])
    cells.sort((a,b)=>a[1]-b[1])
    for (let [x,y,z,id] of cells) {
      if (!this.inside(x,y,z) || !this.onLand((x+.5)/SCALE,(z+.5)/SCALE)) continue
      const top=Math.min(HEIGHT-1,y+3)
      while (y>0 && !this.get(x,y-1,z)) y--
      while (y<top && this.get(x,y,z)) y++
      const i=this.index(x,y,z)
      if (this.data[i] || this.reserved?.(x,y,z)) continue
      this.put(i,x,y,z,id)
      this.marks[i]=RUBBLE
    }
    this.onImpact?.([body.x,Math.max(.15,cells[0][1]/SCALE),body.z],cells[0][3],cells.length,true,Math.abs(body.vy))
    this.discard(body)
  }

  // ---- the clock ----------------------------------------------------------------

  step(dt,player) {
    // Both the voxel field and the rigid solver advance on the same clock.
    // Carry fractional steps rather than changing the solver timestep.
    this.remainder+=dt
    while (this.remainder+1e-10 >= TICK) {
      this.remainder-=TICK
      if (this.beat^=1) {
        this.structure.step()
        if (this.nibbled.length) this.erode()
        this.space?.step()
      }
      for (let k=this.trees.length-1; k>=0; k--) {
        const tree=this.trees[k]
        if (this.topple(tree,TICK)) continue
        this.layDown(tree)
        this.trees.splice(k,1)
      }
      this.rubble.step(player)
      this.fragments(TICK)
    }
  }

  fragments(h) {
    let live = 0
    for (const p of this.particles) {
      p.life -= h
      if (p.life <= 0) continue
      this.particles[live++] = p
      if (p.life < 0.32) p.size *= p.life/(p.life+h)
      if (p.rest) continue
      const y = p.y+(p.vy-.5*GRAVITY*h)*h
      p.vy -= GRAVITY*h
      p.rx += p.spin*h
      p.ry += p.spin*h*0.6
      p.rz += p.spin*h*0.4
      const x = p.x+p.vx*h, z = p.z+p.vz*h
      if ((!this.earth && y < p.size/2) || this.get(Math.floor(x*SCALE),Math.floor(y*SCALE),Math.floor(z*SCALE))) {
        p.rest = Math.abs(p.vy) < 0.8
        p.vy *= -0.29
        p.vx *= 0.55
        p.vz *= 0.55
        p.spin *= 0.6
      } else {
        p.x = x
        p.y = y
        p.z = z
      }
    }
    this.particles.length = live
  }
}

// The moving grids and the city use identical edge and corner rules.
export function trace(field,origin,dir,maxMetres,height) {
  const length = Math.hypot(...dir)
  if (!length) return null
  const axisDir = [dir[0]/length,dir[1]/length,dir[2]/length]
  const step = axisDir.map(Math.sign)
  let distance = 0, end = maxMetres, face = -1
  for (let axis = 0; axis < 3; axis++) {
    const o = origin[axis], d = axisDir[axis], limit = (axis === 1 ? height : axis === 2 ? field.depth : field.width) / SCALE
    const lower = axis===1 && field.earth ? -field.earth.depth/SCALE : 0
    if (!d) {
      if (o < lower || o >= limit) return null
      continue
    }
    const near = ((d > 0 ? lower : limit)-o)/d
    if (near > distance) {
      distance = near
      face = axis
    }
    end = Math.min(end, ((d > 0 ? limit : lower)-o)/d)
  }
  if (distance > end) return null
  const cell = axisDir.map((d,i) => Math.floor((origin[i] + d*(distance+1e-8))*SCALE))
  const next = axisDir.map((d,i) => d ? ((cell[i]+(d > 0))/SCALE-origin[i])/d : Infinity)
  const stride = axisDir.map(d => 1/(Math.abs(d)*SCALE))
  while (distance <= end && cell[1]>=-(field.earth?.depth??0) && field.inside(cell[0],Math.max(0,cell[1]),cell[2])) {
    const id = cell[1]<0 ? field.get(cell[0],cell[1],cell[2]) : field.data[field.index(cell[0],cell[1],cell[2])]
    if (id) {
      const normal = [0,0,0]
      if (face >= 0) normal[face] = -step[face]
      return { point: axisDir.map((d,i) => origin[i] + d*distance), normal, id, distance }
    }
    face = next[0] < next[1] ? 0 : 1
    if (next[2] < next[face]) face = 2
    distance = next[face]
    // Crossing an edge or corner enters just one cell.
    for (let i = 0; i < 3; i++) if (next[i] <= distance + 1e-9) {
      cell[i] += step[i]
      next[i] += stride[i]
    }
  }
  return null
}
