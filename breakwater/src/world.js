import { hinge, isTree, turnTree } from './topple.js'
import { M, foliage, density } from './materials.js'
import { partition } from './fracture.js'
import { Structure } from './structure.js'
import { DebrisSpace, STEP } from './rigid.js'
import { WIDTH, DEPTH as LENGTH, QUAY, inCity } from './geography.js'

export const HEIGHT = 160, SCALE = 8, CHUNK = 32
export const SIZE = WIDTH*SCALE, DEPTH = LENGTH*SCALE, PORT = QUAY*SCALE
export const GRAVITY = 10
const HALF = 0.5 / SCALE, MAX_CHIPS = 480, MAX_BODIES = 64
const radii = [3.9, 2.15, 10.3, 1.15]
export const sheet = new Set([M.Tin,M.Iron,M.Steel,M.Roof])
const unpowered=id=>id===M.Glow ? M.Glass : id===M.Lamp || id===M.Tail ? M.Tin : id
const downhill = [[1,0],[0,1],[-1,0],[0,-1]]
const flexible = new Set(foliage)

// Keep the lowest cell of every column, plus a bounded sample of the
// sides and roof. Use the same budget after a secondary fracture.
function samples(voxels,width) {
  if(voxels.length<=512) return voxels
  const bottom=new Map()
  for(const v of voxels) {
    const col=Math.round((v[0]-voxels[0][0])*SCALE)+width*Math.round((v[2]-voxels[0][2])*SCALE)
    const low=bottom.get(col)
    if(!low || v[1]<low[1]) bottom.set(col,v)
  }
  const out=Array.from(bottom.values())
  for(let i=0;i<voxels.length;i+=Math.ceil(voxels.length/160)) out.push(voxels[i])
  return out
}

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
    this.marks = new Uint8Array(this.data.length)
    this.dirty = new Set(Array.from({ length:this.chunkCount }, (_,i) => i))
    this.structure = new Structure(width,depth)
    this.edits = new Set()
  }

  inside(x,y,z) {
    return x >= 0 && x < this.width && y >= 0 && y < HEIGHT && z >= 0 && z < this.depth
  }
  // Keep the grid rectangular so rays can cross the inlet. Only the two
  // actual quays support players, vehicles and settled rubble.
  onLand(x,z,margin=0) {
    if (this.coastal) return inCity(x,z,margin)
    return x>=margin && z>=margin && x<=this.width/SCALE-margin && z<=this.depth/SCALE-margin
  }
  index(x,y,z) { return x + z*this.width + y*this.plane }
  chunk(x,y,z) { return (x >> 5) + (z >> 5)*this.columns + (y >> 5)*this.layer }

  particles = []
  clusters = []
  seed = 7463
  releases = []
  waiting = []
  dropDelay = 0
  crushDelay = 0
  remainder = 0

  building(...dimensions) {
    this.structure.building(this,...dimensions)
  }

  resetStructure(clear = false) {
    if (this.search || this.waiting.length) this.marks = new Uint8Array(this.data.length)
    this.search = null
    this.releases.length = this.waiting.length = 0
    this.remainder = this.dropDelay = this.crushDelay = 0
    this.space = null
    this.structure.reset(clear)
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  get(x,y,z) {
    if(y<0) return this.earth?.get(x,y,z) ?? 0
    return this.inside(x,y,z) ? this.data[this.index(x,y,z)] : 0
  }

  set(x,y,z,id) {
    if(y<0) return this.earth?.set(x,y,z,id)
    if (!this.inside(x,y,z)) return
    const i = this.index(x,y,z)
    if (this.data[i] === id) return
    const chunk=this.chunk(x,y,z)
    if(this.original && !this.edits.has(chunk)) this.remember(chunk)
    this.data[i] = id
    if(y===0 && this.earth?.open.has(i)) this.earth.dirty.add(chunk)
    this.edits.add(chunk)
    this.dirty.add(chunk)
    // Faces of adjacent chunks can become exposed by a single edit.
    if (!(x & 31) && x) this.dirty.add(this.chunk(x-1,y,z))
    if ((x & 31) === 31 && x+1 < this.width) this.dirty.add(this.chunk(x+1,y,z))
    if (!(y & 31) && y) this.dirty.add(this.chunk(x,y-1,z))
    if ((y & 31) === 31 && y+1 < HEIGHT) this.dirty.add(this.chunk(x,y+1,z))
    if (!(z & 31) && z) this.dirty.add(this.chunk(x,y,z-1))
    if ((z & 31) === 31 && z+1 < this.depth) this.dirty.add(this.chunk(x,y,z+1))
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
          this.dirty.add(key)
        }
    for (let j = y; j < endY; j++) for (let k = z; k < endZ; k++) {
      this.data.fill(id, this.index(x,j,k), this.index(endX,j,k))
    }
  }

  // Clip against the world first, so rays from above a roof work too.
  ray(origin,dir,maxMetres = Infinity) {
    return trace(this,origin,dir,maxMetres,HEIGHT)
  }

  hit(hit,tool = 0) {
    if (!hit || hit.id===M.Bedrock) return 0
    const radius = radii[tool], extent = Math.ceil(radius * 1.65)
    const [cx,cy,cz] = hit.point.map((v,i) => Math.floor(v*SCALE - hit.normal[i]*0.55))
    const cut = [], samples = [], bases=[]
    let removed=0
    const limit = [50,12,100,2][tool]
    for (let y = Math.max(this.earth ? 1-this.earth.depth : 0,cy-extent); y <= Math.min(HEIGHT-1,cy+extent); y++)
      for (let z = Math.max(0,cz-extent); z <= Math.min(this.depth-1,cz+extent); z++)
        for (let x = Math.max(0,cx-extent); x <= Math.min(this.width-1,cx+extent); x++) {
          const i = this.index(x,y,z), id = this.get(x,y,z)
          if (y<0 && (this.earth.locked(x,y,z) || (tool===1 && [M.Stone,M.Shale,M.Concrete,M.Gravel].includes(id)))) continue
          if (!id || (tool===3 && !sheet.has(id))) continue
          // Glass shatters past the cut, timber splits more readily than steel.
          const glass = id === M.Glass || id === M.Glow
          const hard = id === M.Steel || id === M.Iron || id === M.Concrete || id === M.Stone || id === M.Shale
          const reach = radius * (glass ? 1.45 : hard && tool === 0 ? 0.62 : 1)
          const r2 = (x-cx)**2 + (y-cy)**2 + (z-cz)**2
          if (r2 > reach*reach || (r2 > 0.62*reach*reach && r2 > reach*reach*(0.62+this.random()*0.38))) continue
          this.set(x,y,z,0)
          removed++
          if(y>=0) cut.push(i)
          else if(y===-1 && this.data[i+this.plane]) bases.push(i)
          // Reservoir sampling keeps fragments from just the bottom row
          // from consuming the entire particle budget of a large cut.
          const slot = samples.length < limit ? samples.length : Math.floor(this.random()*removed)
          if (slot < limit) samples[slot] = [x,y,z,id]
        }
    for (const cell of samples) this.chip(...cell,hit.normal,tool === 2 ? 5 : 3)
    this.release(cut,hit.normal)
    if(bases.length) this.release(bases,hit.normal)
    return removed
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

  release(cut,normal,structural = true) {
    if (!cut.length) return
    if (structural) this.structure.damage(cut)
    this.releases.push({cut,normal})
    if (!this.search) this.resolve()
  }

  resolve() {
    if (!this.search) {
      const {cut,normal} = this.releases.shift()
      this.search = this.connected(cut,normal)
    }
    if (this.search.next().done) this.search = null
  }

  // Partial support loss can break an overloaded bay before the whole
  // component detaches. Work on one panel at a time, keeping a hard limit
  // on both the number of active bodies and the rate of mesh replacement.
  fractureStep(h) {
    this.crushDelay = Math.max(0,this.crushDelay-h)
    this.dropDelay = Math.max(0,this.dropDelay-h)
    if (this.search || this.releases.length) this.resolve()
    if (this.search || this.releases.length || this.dropDelay || this.clusters.length >= MAX_BODIES) return
    if (this.structure.changed.size) this.structure.evaluate()
    if (!this.waiting.length && !this.structure.panels.length) return
    const delay = this.waiting.length+this.structure.panels.length > 50 ? 0.021 : 0.03
    // Visit overlapping load failures while the disconnected cells are
    // still marked. Otherwise their settled rubble could be picked up twice.
    for (let tries = 0; this.structure.panels.length && tries < 6; tries++) {
      const cells = this.structure.take(this)
      if (!cells.length) continue
      this.drop(cells,[0,1,0])
      this.release(cells,[0,1,0],false)
      this.dropDelay = delay
      return
    }
    if (this.structure.panels.length || !this.waiting.length) return
    const {cells,normal,tree} = this.waiting.pop()
    this.drop(cells,normal,tree && isTree(cells,this.data))
    this.dropDelay = delay
  }

  // Only an exposed face needs a new path to ground. A successful search
  // certifies its whole frontier. Suspend very large searches between ticks.
  // Marks: 1 visiting, 2 supported, 3 detached but waiting for a body slot.
  *connected(cut,normal) {
    const marks = this.marks, cells = this.data
    const supported = [], region = [], stack = [], seeds = []
    let anchored = false, budget = 8192, instant = 0
    const supportedBase=i=>i<this.plane && !this.earth?.open.has(i)
    const visit = i => {
      if (!cells[i]) return
      if (supportedBase(i) || marks[i] >= 2) anchored = true
      else if (!marks[i]) {
        marks[i] = 1
        stack.push(i)
        region.push(i)
      }
    }
    const adjacent = (i,callback) => {
      const x = i % this.width, z = (i % this.plane - x)/this.width
      if (i+this.plane < cells.length) callback(i+this.plane)
      if (x > 0) callback(i-1)
      if (x+1 < this.width) callback(i+1)
      if (z > 0) callback(i-this.width)
      if (z+1 < this.depth) callback(i+this.width)
      if (i >= this.plane) callback(i-this.plane) // depth-first, down first
    }
    const collect = i => {
      if (cells[i] && !marks[i] && !supportedBase(i)) seeds.push(i)
    }
    for (const i of cut) {
      if(i<0) collect(i+this.plane) // support was excavated directly below this cell
      else adjacent(i,collect)
    }
    for (const start of seeds) {
      if (!cells[start] || marks[start]) continue
      anchored = false
      visit(start)
      while (stack.length && !anchored) {
        const i = stack.pop()
        if (cells[i]) adjacent(i,visit)
        if (--budget === 0) {
          yield
          budget = 8192
        }
      }
      if (anchored) {
        for (const i of region) {
          marks[i] = 2
          supported.push(i)
        }
      } else if (isTree(region,cells)) {
        // Keep a canopy together even when the trunk crosses mesh seams.
        if (this.clusters.length < MAX_BODIES) this.drop(region,normal,true)
        else {
          for (const i of region) marks[i]=3
          this.waiting.push({cells:region.slice(),normal,tree:true})
        }
      } else if (region.length < 5 ||
                 (region.length <= 1350 && instant++ < 6 && this.clusters.length < MAX_BODIES)) {
        this.drop(region,normal)
      } else {
        const pieces=yield* partition(this,region,normal)
        this.waiting.push(...pieces)
      }
      stack.length = region.length = 0
    }
    for (const i of supported) marks[i] = 0
  }

  drop(cells,normal,tree=false) {
    const voxels = []
    let x = 0, y = 0, z = 0, mass = 0
    let lowY = HEIGHT, footX = 0, footZ = 0, feet = 0
    for (const i of cells) {
      this.marks[i] = 0
      const id = this.data[i]
      if (!id) continue
      const a = i % this.width, b = Math.floor(i/this.plane), c = (i%this.plane-a)/this.width
      this.set(a,b,c,0)
      const m = density[id]
      x += a*m
      y += b*m
      z += c*m
      mass += m
      voxels.push([a,b,c,id])
      // A hanging branch can reach below the cut. Only woody cells
      // can locate the pivot, even when the lowest needle is metres away.
      if (tree && flexible.has(id)) continue
      if (b < lowY) {
        lowY = b
        footX = footZ = feet = 0
      }
      if (b === lowY) {
        footX += a
        footZ += c
        feet++
      }
    }
    const count = voxels.length
    if (count < 5) {
      for (const v of voxels) this.chip(...v,normal,2)
      return
    }
    x = (x/mass+0.5)/SCALE
    y = (y/mass+0.5)/SCALE
    z = (z/mass+0.5)/SCALE
    // Approximate the angular impulse as the last contact gives way.
    // The top tips towards the overhang, then keeps its angular velocity.
    const dx = x-(footX/feet+.5)/SCALE, dz = z-(footZ/feet+.5)/SCALE
    const lever = .52 / Math.max(1, y-lowY/SCALE, Math.hypot(dx,dz))
    for (const v of voxels) {
      v[0] = (v[0]+0.5)/SCALE-x
      v[1] = (v[1]+0.5)/SCALE-y
      v[2] = (v[2]+0.5)/SCALE-z
    }
    const contacts=samples(voxels,this.width)
    const speed = 2.45/Math.cbrt(mass)
    const spin = Math.min(3,speed*1.6)
    this.clusters.push({ x,y,z,mass,voxels,contacts, rx:0,ry:0,rz:0,
      vx: (-normal[0]+(this.random()-0.5)*.58)*speed, vy: 0,
      vz: (-normal[2]+(this.random()-0.5)*.58)*speed,
      wx: dz*lever+(this.random()-0.5)*spin, wy: (this.random()-0.5)*spin*.55,
      wz: -dx*lever+(this.random()-0.5)*spin,
    })
    if(tree) {
      const body=this.clusters.at(-1)
      const foot=[x-dx,(lowY+.5)/SCALE,z-dz]
      body.hinge=hinge(body,foot,normal,density,GRAVITY)
    }
    if (count >= 24) this.onFracture?.([x,y,z],voxels[0][3],count,tree)
  }

  topple(body,h) {
    const tree=body.hinge, {foot,offset}=tree
    const base=foot[1]+(tree.fall-.5*GRAVITY*h)*h
    if(base>=HALF && !tree.base.some(([x,y,z])=>
      this.get(Math.floor(x*SCALE),Math.floor((base+y)*SCALE),Math.floor(z*SCALE)))) {
      foot[1]=base
      tree.fall-=GRAVITY*h
    } else tree.fall=0
    const next=turnTree(tree,h), r=rotation(next)
    next.x=foot[0]+dot(r,0,offset)
    next.y=foot[1]+dot(r,3,offset)
    next.z=foot[2]+dot(r,6,offset)
    if(this.contact(tree.outer,next,r,flexible)!==-1) return false
    body.vy=(next.y-body.y)/h
    Object.assign(body,next)
    if(body.vy < -1) this.onFall?.(body,r)
    return tree.angle<Math.PI*.5
  }

  step(dt,player) {
    // Both the voxel field and the rigid solver advance on the same clock.
    // Carry fractional steps rather than changing the solver timestep.
    this.remainder+=dt
    const h=STEP
    while (this.remainder+1e-10 >= h) {
      this.remainder-=h
      this.fractureStep(h)
      if(this.clusters.length) {
        this.space??=new DebrisSpace(SCALE,GRAVITY,MAX_BODIES)
        this.space.advance(this.clusters)
      }
      for (let i = this.clusters.length-1; i >= 0; i--) {
        const b = this.clusters[i]
        if(b.hinge) {
          if(!this.topple(b,h)) {
            this.land(b,player)
            this.clusters.splice(i,1)
          }
          continue
        }
        const next=b.next
        const rotationNext=rotation(next)
        if (this.contact(b.contacts,next,rotationNext) === -1) {
          Object.assign(b,next)
          if (b.vy < -1 && b.voxels.length >= 24) this.onFall?.(b,rotationNext)
          continue
        }
        const down = {...b,y:next.y}
        const contact = this.contact(b.contacts,down)
        if (contact === -1) {
          // Keep the tangential component of a glancing blow. A beam
          // catching on a wall can still slide along it and tumble.
          const r=rotation(b)
          down.x=next.x
          if(this.contact(b.contacts,down,r)!==-1) {
            down.x=b.x
            b.vx*=-.12
          }
          down.z=next.z
          if(this.contact(b.contacts,down,r)!==-1) {
            down.z=b.z
            b.vz*=-.12
          }
          b.x=down.x; b.y=down.y; b.z=down.z
          if(this.contact(b.contacts,b,rotationNext)===-1) {
            b.rx=next.rx; b.ry=next.ry; b.rz=next.rz
          } else {
            b.wx*=.6; b.wy*=.6; b.wz*=.6
          }
          this.space.rewind(b)
        } else if (b.vy > 0) {
          b.vy=0
          this.space.rewind(b)
        } else if (!this.crushDelay && b.vy < -6.5 &&
          b.voxels.length >= 96 && contact > 6*this.plane && this.crush(contact,b)) {
          this.crushDelay = 0.045
          this.space.rewind(b)
        } else if (this.bounce(b,down)) {
          continue
        } else {
          this.space.remove(b)
          const upper = this.breakOnImpact(b,player)
          if (upper) this.clusters[i] = upper
          else {
            this.land(b,player)
            this.clusters.splice(i,1)
          }
        }
      }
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

  // Return the impacted cell, -1 for free space or -2 for the fixed quay.
  contact(voxels,pose,r=rotation(pose),yielding) {
    for (const v of voxels) {
      const y = pose.y + dot(r,3,v)
      if (y < HALF && (!this.earth || y < (1-this.earth.depth)/SCALE)) return -2
      const x = pose.x + dot(r,0,v), z = pose.z + dot(r,6,v)
      const a = Math.floor(x*SCALE), b = Math.floor(y*SCALE), c = Math.floor(z*SCALE)
      const id=this.get(a,b,c)
      if (id && !yielding?.has(id)) return b<0 ? -2 : this.index(a,b,c)
    }
    return -1
  }

  // Distinguish a flat landing from an edge strike. Use the centre of
  // the actual support patch, including basement floors and isolated beams.
  bounce(body,down) {
    const speed=-body.vy, n=body.voxels.length
    body.impactSpeed=Math.max(body.impactSpeed??0,speed)
    if(body.split || n>1350 || (body.bounces??0)>=3 || speed<.65 ||
      (n>=240 && speed>=4.8)) return false
    const r=rotation(body)
    let x=0,y=0,z=0,count=0
    for(const v of body.contacts) {
      const b=down.y+dot(r,3,v)
      const a=down.x+dot(r,0,v), c=down.z+dot(r,6,v)
      if(!this.get(Math.floor(a*SCALE),Math.floor(b*SCALE),Math.floor(c*SCALE)) &&
        b>=(this.earth?(1-this.earth.depth)/SCALE:HALF)) continue
      x+=a; y+=b; z+=c
      count++
    }
    if(!count) return false
    const point=[x/count,y/count-HALF,z/count]
    const arm=Math.hypot(point[0]-body.x,point[2]-body.z)
    const metal=sheet.has(body.voxels[0][3])
    const restitution=metal?.26:.14
    if(arm<.12 && speed*restitution<.5) return false
    this.space.rebound(body,point,restitution)
    body.bounces=(body.bounces??0)+1
    return true
  }

  // A shelf, window frame or chair knocked down a short distance keeps
  // its joints. Snap only near an axis-aligned orientation and require a
  // stable footprint. Never stamp over the player, walls or a parked car.
  restWhole(body,r,bottom,player) {
    if(body.hinge || body.split || body.impactSpeed>4.65 || body.voxels.length>1350) return false
    const axes=r.map(v=>Math.abs(v)>.88?Math.sign(v):0)
    if(axes.reduce((sum,v)=>sum+Math.abs(v),0)!==3) return false
    const cells=[]
    let descent=HEIGHT, minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity
    const first=body.voxels[0]
    // Round one origin, not every world position. Two neighbouring cells
    // must never round to the same address near a grid boundary.
    const origin=[body.x,body.y,body.z].map((p,i)=>{
      const start=dot(axes,3*i,first)*SCALE
      return Math.floor(p*SCALE+start)-start
    })
    for(const v of body.voxels) {
      const x=Math.round(origin[0]+dot(axes,0,v)*SCALE), z=Math.round(origin[2]+dot(axes,6,v)*SCALE)
      const y=Math.round(origin[1]+dot(axes,3,v)*SCALE)+1
      if(y<bottom || !this.inside(x,Math.max(0,y),z) ||
        !this.onLand((x+.5)/SCALE,(z+.5)/SCALE) || this.get(x,y,z)) return false
      let a=y
      while(a>bottom && !this.get(x,a-1,z) && y-a<=descent) a--
      if(y-a<descent) {
        minX=minZ=Infinity
        maxX=maxZ=-Infinity
        descent=y-a
      }
      if(y-a===descent) {
        minX=Math.min(minX,x); maxX=Math.max(maxX,x+1)
        minZ=Math.min(minZ,z); maxZ=Math.max(maxZ,z+1)
      }
      cells.push([x,y,z,v[3]])
    }
    if(descent>5 || body.x*SCALE<minX || body.x*SCALE>maxX ||
      body.z*SCALE<minZ || body.z*SCALE>maxZ) return false
    for(const [x,y,z] of cells) {
      if(this.reserved?.(x,y-descent,z) ||
        (player && Math.abs((x+.5)/SCALE-player.x)<.4 && Math.abs((z+.5)/SCALE-player.z)<.4 &&
        (y-descent)/SCALE<player.y+player.height && (y-descent+1)/SCALE>player.y)) return false
    }
    for(const [x,y,z,id] of cells) this.set(x,y-descent,z,unpowered(id))
    return true
  }

  // A descending slab spends energy breaking individual cells. A light
  // floor may leave enough speed to breach the next storey as well.
  crush(i,body) {
    const x = i%this.width, z = (i/this.width|0)%this.depth, y = i/this.plane|0
    const id = this.data[i]
    const hard = sheet.has(id) || id === M.Concrete || id === M.Stone || id === M.Shale
    const size = Math.cbrt(body.mass)*-body.vy*(hard ? 0.043 : 0.066)
    if (size < 2) return false
    const r = Math.min(7,Math.round(size)), cut = []
    let work=0
    for (let b=y-r; b<=y+1; b++) for (let c=z-r; c<=z+r; c++) for (let a=x-r; a<=x+r; a++) {
      if (!this.get(a,b,c) || this.marks[this.index(a,b,c)] >= 3) continue
      if ((x-a)**2+(z-c)**2+1.5*(y-b)**2 > r*r*(0.78+this.random()*0.22)) continue
      const material = this.get(a,b,c)
      work+=density[material]*(sheet.has(material)?65:material===M.Concrete?47:22)
      this.set(a,b,c,0)
      cut.push(this.index(a,b,c))
      if (cut.length <= 6 || cut.length%12 === 0) this.chip(a,b,c,material,[0,1,0],3)
    }
    if (!cut.length) return false
    const energy=.5*body.mass*body.vy*body.vy
    body.vy=-Math.sqrt(2*Math.max(0,energy*.76-work)/body.mass)
    this.release(cut,[0,1,0])
    this.onFracture?.([(x+0.5)/SCALE,(y+0.5)/SCALE,(z+0.5)/SCALE],id,cut.length)
    return true
  }

  // A tall wall buckles at the foot before its top reaches the street.
  // Split once, in world height, and reuse the same moving-body slot.
  breakOnImpact(b,player) {
    if (b.split || b.voxels.length < 240 || b.vy > -4.8) return
    const r = rotation(b)
    let low = Infinity, high = -Infinity
    for (const v of b.voxels) {
      const h = dot(r,3,v)
      low = Math.min(low,h)
      high = Math.max(high,h)
    }
    if (high-low < 1.8) return
    const lower = [], upper = []
    // Find a weak band in the lower half. Thin window piers and gaps
    // give before a solid lintel or a reinforced slab.
    const layers=new Float64Array(Math.floor((high-low)*SCALE)+2)
    for(const v of b.voxels) {
      const id=v[3]
      const stiffness=id===M.Glass || id===M.Glow ? .14 : density[id]
      layers[Math.round((dot(r,3,v)-low)*SCALE)]+=stiffness
    }
    let seam=low+.42*(high-low), weakest=Infinity
    for(let i=Math.ceil(layers.length*.23);i<layers.length*.63;i++) {
      const strength=(layers[i-1]+2*layers[i]+layers[i+1])*(1+Math.abs(i/layers.length-.42))
      if(strength<weakest) { weakest=strength; seam=low+i/SCALE }
    }
    const center = [0,0,0]
    let mass = 0
    for (const v of b.voxels) {
      const h = dot(r,3,v)
      if (h < seam+.18*Math.sin(v[0]*4+v[2]*2)) {
        lower.push(v)
        continue
      }
      const m = density[v[3]]
      for (let a=0;a<3;a++) center[a] += v[a]*m
      mass += m
      upper.push(v)
    }
    if (lower.length < 48 || upper.length < 48) return
    for (let a=0;a<3;a++) center[a] /= mass
    const dx = dot(r,0,center), dy = dot(r,3,center), dz = dot(r,6,center)
    // Recentring in local space and shifting by the rotated offset keeps
    // every remaining voxel in place on the exact frame the seam opens.
    const voxels = upper.map(v => [v[0]-center[0],v[1]-center[1],v[2]-center[2],v[3]])
    this.land({...b,voxels:lower},player)
    const kick = Math.min(1.7,-b.vy*.15)/Math.max(.5,Math.hypot(dx,dz))
    return {...b,voxels,contacts:samples(voxels,this.width),mass,split:true,extent:undefined,impacts:undefined,impactSpeed:0,
      x:b.x+dx,y:b.y+dy,z:b.z+dz,
      vx:b.vx+b.wy*dz-b.wz*dy+dx*kick,vy:(b.vy+b.wz*dx-b.wx*dz)*.48,
      vz:b.vz+b.wx*dy-b.wy*dx+dz*kick,
      wx:b.wx+dz*kick,wz:b.wz-dx*kick}
  }

  land(body,player) {
    // At impact the section crumples into rubble. Deposit from the bottom
    // up, letting fast impacts scatter material down steep faces. This keeps
    // a dropped pillar from simply rebuilding itself standing upright.
    const bottom=this.earth ? 1-this.earth.depth : 0
    const r = rotation(body)
    const speed=Math.max(body.impactSpeed??0,Math.abs(body.vy))
    if(this.restWhole(body,r,bottom,player)) {
      let foot=body.voxels[0]
      for(const v of body.voxels) if(dot(r,3,v)<dot(r,3,foot)) foot=v
      const point=[body.x,Math.max(bottom/SCALE+.15,body.y+dot(r,3,foot)),body.z]
      this.onImpact?.(point,foot[3],body.voxels.length,false,speed)
      return
    }
    const cells = body.voxels.map(v => [
      Math.floor((body.x + dot(r,0,v))*SCALE),
      Math.floor((body.y + dot(r,3,v))*SCALE),
      Math.floor((body.z + dot(r,6,v))*SCALE), v[3],
    ])
    cells.sort((a,b) => a[1]-b[1])
    const energy = Math.min(1,speed/11)
    const spread = Math.min(19,Math.round((0.6+energy)*Math.cbrt(cells.length)))
    const chipChance = Math.min(.09,22/cells.length)
    const point = [body.x,Math.max(bottom/SCALE+.15,(cells[0][1]+1)/SCALE),body.z]
    for (let [x,y,z,id] of cells) {
      // Fold the compressed boughs onto the surface as the trunk settles.
      if (body.hinge && y<0) y=0
      if (y<bottom || !this.inside(x,Math.max(0,y),z) || !this.onLand((x+.5)/SCALE,(z+.5)/SCALE)) continue
      // Power is severed on impact. Landed pieces of signs and fixtures
      // keep their glass/metal response without lighting the pile.
      id=unpowered(id)
      const startX = x, startZ = z, height = Math.min(HEIGHT-1,y+3)
      while (y > bottom && !this.get(x,y-1,z)) y--
      while (y <= height && this.get(x,y,z)) y++
      // Try two ballistic landings per cell. Prefer lower landing sites,
      // but never spill through the far side of a wall. Short falls retain
      // more of their silhouette than sections dropped from the roof.
      for (let toss=0; toss<2 && spread>1 && !body.hinge; toss++) {
        const dx = Math.round((2*this.random()-1)*spread)
        const dz = Math.round((2*this.random()-1)*spread)
        const a = startX+dx, c = startZ+dz
        if (!this.inside(a,height,c) || !this.onLand((a+.5)/SCALE,(c+.5)/SCALE) || this.get(a,height,c)) continue
        const steps = Math.max(Math.abs(dx),Math.abs(dz))
        let t = 1
        for (; t<steps; t++) {
          if (this.get(startX+Math.round(dx*t/steps),height,startZ+Math.round(dz*t/steps))) break
        }
        if (t<steps) continue
        let landing = height
        while (landing>bottom && !this.get(a,landing-1,c)) landing--
        if (landing < y || (landing === y && this.random()<0.5)) {
          x = a
          y = landing
          z = c
        }
      }
      if (y > height) continue
      for (let roll = 0; roll < 3 && y >= 2; roll++) {
        const start = Math.floor(this.random()*4)
        const before = y
        for (let k = 0; k < 4; k++) {
          const [dx,dz] = downhill[(k+start)%4]
          const i = x+dx, j = z+dz
          if (!this.inside(i,y,j) || !this.onLand((i+.5)/SCALE,(j+.5)/SCALE) ||
              this.get(i,y,j) || this.get(i,y-1,j) || this.get(i,y-2,j)) continue
          x = i
          z = j
          while (y > bottom && !this.get(x,y-1,z)) y--
          break
        }
        if (before === y) break
      }
      if (this.reserved?.(x,y,z)) continue
      if (player && Math.abs((x+0.5)/SCALE-player.x) < 0.4 &&
        Math.abs((z+0.5)/SCALE-player.z) < 0.4 && y/SCALE < player.y+player.height &&
        (y+1)/SCALE > player.y) continue
      this.set(x,y,z,id)
      if (this.random() < chipChance) this.chip(x,y+1,z,id,[0,.28,0],1.85+3.45*energy)
    }
    this.onImpact?.(point,cells[0][3],cells.length,!!body.hinge,speed)
  }
}

// Row-major Rx Ry Rz, matching the engine's default XYZ Euler order.
function rotation({rx,ry,rz}) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry)
  const e = Math.cos(rz), f = Math.sin(rz)
  return [c*e,-c*f,d, a*f+b*d*e,a*e-b*d*f,-b*c, b*f-a*d*e,b*e+a*d*f,a*c]
}

const dot = (r,i,v) => r[i]*v[0] + r[i+1]*v[1] + r[i+2]*v[2]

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
