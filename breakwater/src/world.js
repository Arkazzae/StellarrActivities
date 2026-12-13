import { M } from './materials.js'
import { Structure } from './structure.js'

export const SIZE = 384, HEIGHT = 160, SCALE = 8, CHUNK = 32
export const GRAVITY = 10
// Relative masses for the same occupied volume. Thin shells are lighter
// than solid masonry. These weights affect inertia, never acceleration.
const density = new Float32Array(256).fill(1)
for (const id of [M.Wood,M.Plank,M.Timber,M.Bark,M.Glass,M.Glow,M.Roof,M.Tin]) density[id] = .53
for (const id of [M.Leaf,M.Pine,M.Grass,M.Moss]) density[id] = .15
for (const id of [M.Brick,M.Concrete,M.Stone]) density[id] = 1.65
for (const id of [M.Iron,M.Steel]) density[id] = 2.4
const PLANE = SIZE * SIZE, ROW = SIZE / CHUNK, LAYER = ROW * ROW
const HALF = 0.5 / SCALE, MAX_CHIPS = 480, MAX_BODIES = 64
const radii = [3.9, 2.15, 10.3, 1.15]
export const sheet = new Set([M.Tin,M.Iron,M.Steel,M.Roof])
const downhill = [[1,0],[0,1],[-1,0],[0,-1]]
const inside = (x,y,z) => x >= 0 && x < SIZE && y >= 0 && y < HEIGHT && z >= 0 && z < SIZE
const index = (x,y,z) => x + z * SIZE + y * PLANE
const chunk = (x,y,z) => (x >> 5) + (z >> 5) * ROW + (y >> 5) * LAYER

// The field uses integer cell addresses. Picking, player motion and the
// transient bodies all use metres. The immutable quay sits below row zero.
export class World {
  data = new Uint8Array(PLANE * HEIGHT)
  dirty = new Set(Array.from({ length: LAYER * HEIGHT / CHUNK }, (_, i) => i))
  particles = []
  clusters = []
  marks = new Uint8Array(this.data.length)
  seed = 7463
  structure = new Structure(SIZE)
  releases = []
  waiting = []
  dropDelay = 0
  crushDelay = 0

  building(...dimensions) {
    this.structure.building(this,...dimensions)
  }

  resetStructure(clear = false) {
    if (this.search || this.waiting.length) this.marks.fill(0)
    this.search = null
    this.releases.length = this.waiting.length = 0
    this.dropDelay = this.crushDelay = 0
    this.structure.reset(clear)
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  get(x,y,z) {
    return inside(x,y,z) ? this.data[index(x,y,z)] : 0
  }

  set(x,y,z,id) {
    if (!inside(x,y,z)) return
    const i = index(x,y,z)
    if (this.data[i] === id) return
    this.data[i] = id
    this.dirty.add(chunk(x,y,z))
    // Faces of adjacent chunks can become exposed by a single edit.
    if (!(x & 31) && x) this.dirty.add(chunk(x-1,y,z))
    if ((x & 31) === 31 && x+1 < SIZE) this.dirty.add(chunk(x+1,y,z))
    if (!(y & 31) && y) this.dirty.add(chunk(x,y-1,z))
    if ((y & 31) === 31 && y+1 < HEIGHT) this.dirty.add(chunk(x,y+1,z))
    if (!(z & 31) && z) this.dirty.add(chunk(x,y,z-1))
    if ((z & 31) === 31 && z+1 < SIZE) this.dirty.add(chunk(x,y,z+1))
  }

  box(x,y,z,w,h,d,id) {
    const endX = Math.min(x+w,SIZE), endY = Math.min(y+h,HEIGHT), endZ = Math.min(z+d,SIZE)
    x = Math.max(x,0)
    y = Math.max(y,0)
    z = Math.max(z,0)
    if (endX <= x || endY <= y || endZ <= z) return
    for (let j = y; j < endY; j++) for (let k = z; k < endZ; k++) {
      this.data.fill(id, index(x,j,k), index(endX,j,k))
    }
    for (let j = Math.max(y-1,0) >> 5; j <= (Math.min(endY,HEIGHT-1) >> 5); j++)
      for (let k = Math.max(z-1,0) >> 5; k <= (Math.min(endZ,SIZE-1) >> 5); k++)
        for (let i = Math.max(x-1,0) >> 5; i <= (Math.min(endX,SIZE-1) >> 5); i++)
          this.dirty.add(i + k*ROW + j*LAYER)
  }

  // Clip against the world first, so rays from above a roof work too.
  ray(origin,dir,maxMetres = Infinity) {
    const length = Math.hypot(...dir)
    if (!length) return null
    const axisDir = [dir[0]/length,dir[1]/length,dir[2]/length]
    const step = axisDir.map(Math.sign)
    let distance = 0, end = maxMetres, face = -1
    for (let axis = 0; axis < 3; axis++) {
      const o = origin[axis], d = axisDir[axis], limit = (axis === 1 ? HEIGHT : SIZE) / SCALE
      if (!d) {
        if (o < 0 || o >= limit) return null
        continue
      }
      const near = ((d > 0 ? 0 : limit)-o)/d
      if (near > distance) {
        distance = near
        face = axis
      }
      end = Math.min(end, ((d > 0 ? limit : 0)-o)/d)
    }
    if (distance > end) return null
    const cell = axisDir.map((d,i) => Math.floor((origin[i] + d*(distance+1e-8))*SCALE))
    const next = axisDir.map((d,i) => d ? ((cell[i]+(d > 0))/SCALE-origin[i])/d : Infinity)
    const stride = axisDir.map(d => 1/(Math.abs(d)*SCALE))
    while (distance <= end && inside(cell[0],cell[1],cell[2])) {
      const id = this.data[index(cell[0],cell[1],cell[2])]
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

  hit(hit,tool = 0) {
    if (!hit) return 0
    const radius = radii[tool], extent = Math.ceil(radius * 1.65)
    const [cx,cy,cz] = hit.point.map((v,i) => Math.floor(v*SCALE - hit.normal[i]*0.55))
    const cut = [], samples = []
    const limit = [50,12,100,2][tool]
    for (let y = Math.max(0,cy-extent); y <= Math.min(HEIGHT-1,cy+extent); y++)
      for (let z = Math.max(0,cz-extent); z <= Math.min(SIZE-1,cz+extent); z++)
        for (let x = Math.max(0,cx-extent); x <= Math.min(SIZE-1,cx+extent); x++) {
          const i = index(x,y,z), id = this.data[i]
          if (!id || (tool===3 && !sheet.has(id))) continue
          // Glass shatters past the cut, timber splits more readily than steel.
          const glass = id === M.Glass || id === M.Glow
          const hard = id === M.Steel || id === M.Iron || id === M.Concrete || id === M.Stone
          const reach = radius * (glass ? 1.45 : hard && tool === 0 ? 0.62 : 1)
          const r2 = (x-cx)**2 + (y-cy)**2 + (z-cz)**2
          if (r2 > reach*reach || (r2 > 0.62*reach*reach && r2 > reach*reach*(0.62+this.random()*0.38))) continue
          this.set(x,y,z,0)
          cut.push(i)
          // Reservoir sampling keeps fragments from just the bottom row
          // from consuming the entire particle budget of a large cut.
          const slot = samples.length < limit ? samples.length : Math.floor(this.random()*cut.length)
          if (slot < limit) samples[slot] = [x,y,z,id]
        }
    for (const cell of samples) this.chip(...cell,hit.normal,tool === 2 ? 5 : 3)
    this.release(cut,hit.normal)
    return cut.length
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
    const {cells,normal} = this.waiting.pop()
    this.drop(cells,normal)
    this.dropDelay = delay
  }

  // Only an exposed face needs a new path to ground. A successful search
  // certifies its whole frontier. Suspend very large searches between ticks.
  // Marks: 1 visiting, 2 supported, 3 detached but waiting for a body slot.
  *connected(cut,normal) {
    const marks = this.marks, cells = this.data
    const supported = [], region = [], stack = [], seeds = []
    let anchored = false, budget = 8192, instant = 0
    const visit = i => {
      if (!cells[i]) return
      if (i < PLANE || marks[i] >= 2) anchored = true
      else if (!marks[i]) {
        marks[i] = 1
        stack.push(i)
        region.push(i)
      }
    }
    const adjacent = (i,callback) => {
      const x = i % SIZE, z = (i % PLANE - x)/SIZE
      if (i+PLANE < cells.length) callback(i+PLANE)
      if (x > 0) callback(i-1)
      if (x+1 < SIZE) callback(i+1)
      if (z > 0) callback(i-SIZE)
      if (z+1 < SIZE) callback(i+SIZE)
      if (i >= PLANE) callback(i-PLANE) // depth-first, down first
    }
    const collect = i => {
      if (cells[i] && !marks[i] && i >= PLANE) seeds.push(i)
    }
    for (const i of cut) adjacent(i,collect)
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
      } else if (region.length < 5 ||
                 (region.length <= 1350 && instant++ < 6 && this.clusters.length < MAX_BODIES)) {
        this.drop(region,normal)
      } else {
        // Keep the entire section visible while splitting it into slabs.
        // Buckets line up with render chunks to limit remeshing per drop.
        const parts = new Map()
        // Deep sections keep neighbouring walls and floors together.
        // Broad flat roofs split into smaller, independently moving plates.
        let min=HEIGHT, max=0
        for (const i of region) {
          const y = i/PLANE|0
          min = Math.min(min,y)
          max = Math.max(max,y)
          if (max-min >= 16) break
        }
        const shift = max-min >= 16 ? 5 : 4
        const width = SIZE >> shift
        for (const i of region) {
          marks[i] = 3
          const x = i%SIZE, z = (i/SIZE|0)%SIZE, y = i/PLANE|0
          // Keep the full height of a storey together during free fall.
          const key = (x>>shift)+width*((z>>shift)+width*(y>>5))
          let part = parts.get(key)
          if (!part) {
            part = {cells:[],normal,y}
            parts.set(key,part)
          }
          part.cells.push(i)
          if (--budget === 0) {
            yield
            budget = 8192
          }
        }
        this.waiting.push(...Array.from(parts.values()).sort((a,b) => b.y-a.y))
      }
      stack.length = region.length = 0
    }
    for (const i of supported) marks[i] = 0
  }

  drop(cells,normal) {
    const voxels = []
    let x = 0, y = 0, z = 0, mass = 0
    let lowY = HEIGHT, footX = 0, footZ = 0, feet = 0
    for (const i of cells) {
      this.marks[i] = 0
      const id = this.data[i]
      if (!id) continue
      const a = i % SIZE, b = Math.floor(i/PLANE), c = (i%PLANE-a)/SIZE
      this.set(a,b,c,0)
      const m = density[id]
      x += a*m
      y += b*m
      z += c*m
      mass += m
      if (b < lowY) {
        lowY = b
        footX = footZ = feet = 0
      }
      if (b === lowY) {
        footX += a
        footZ += c
        feet++
      }
      voxels.push([a,b,c,id])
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
    // Keep the full mesh, but bound collision work for large slabs. Preserve
    // each column's low point so thin floors do not pass through the ground.
    const bottom = count > 512 ? new Map() : null
    for (const v of voxels) {
      if (bottom) {
        const col = v[0]+SIZE*v[2]
        const low = bottom.get(col)
        if (!low || low[1]+y > (v[1]+0.5)/SCALE) bottom.set(col,v)
      }
      v[0] = (v[0]+0.5)/SCALE-x
      v[1] = (v[1]+0.5)/SCALE-y
      v[2] = (v[2]+0.5)/SCALE-z
    }
    const contacts = bottom ? Array.from(bottom.values()) : voxels
    if (bottom) for (let i=0; i<count; i+=Math.ceil(count/160)) contacts.push(voxels[i])
    const speed = 3.5/Math.cbrt(mass)
    const spin = Math.min(3,speed*1.6)
    this.clusters.push({ x,y,z,mass,voxels,contacts, rx:0,ry:0,rz:0,
      vx: (normal[0]+this.random()-0.5)*speed, vy: 0,
      vz: (normal[2]+this.random()-0.5)*speed,
      wx: dz*lever+(this.random()-0.5)*spin, wy: (this.random()-0.5)*spin*.55,
      wz: -dx*lever+(this.random()-0.5)*spin,
    })
    if (count >= 24) this.onFracture?.([x,y,z],voxels[0][3],count)
  }

  step(dt,player) {
    // Limit vertical travel per collision test even after a long fall.
    while (dt > 1e-9) {
      const h = Math.min(dt,1/180)
      dt -= h
      this.fractureStep(h)
      for (let i = this.clusters.length-1; i >= 0; i--) {
        const b = this.clusters[i]
        const y = b.y+(b.vy-.5*GRAVITY*h)*h
        b.vy -= GRAVITY*h
        const next = { x:b.x+b.vx*h, y, z:b.z+b.vz*h,
          rx:b.rx+b.wx*h, ry:b.ry+b.wy*h, rz:b.rz+b.wz*h }
        if (this.contact(b.contacts,next) === -1) {
          Object.assign(b,next)
          continue
        }
        const down = {...b,y}
        const contact = this.contact(b.contacts,down)
        if (contact === -1) {
          // A corner caught a wall. It can still slide down.
          b.y = y
          b.vx = b.vz = b.wx = b.wy = b.wz = 0
        } else if (b.vy > 0) b.vy = 0
        else if (!b.crushed && !this.crushDelay && b.vy < -6.5 &&
          b.voxels.length >= 96 && contact > 6*PLANE && this.crush(contact,b)) {
          b.crushed = true
          b.vy *= 0.62
          this.crushDelay = 0.045
        } else {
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
        if (y < p.size/2 || this.get(Math.floor(x*SCALE),Math.floor(y*SCALE),Math.floor(z*SCALE))) {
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
  contact(voxels,pose) {
    const r = rotation(pose)
    for (const v of voxels) {
      const y = pose.y + dot(r,3,v)
      if (y < HALF) return -2
      const x = pose.x + dot(r,0,v), z = pose.z + dot(r,6,v)
      const a = Math.floor(x*SCALE), b = Math.floor(y*SCALE), c = Math.floor(z*SCALE)
      if (this.get(a,b,c)) return index(a,b,c)
    }
    return -1
  }

  // A heavy section can punch through a lower deck once. Use the same
  // connectivity checks as a tool hit so adjacent loads can follow it down.
  crush(i,body) {
    const x = i%SIZE, z = (i/SIZE|0)%SIZE, y = i/PLANE|0
    const id = this.data[i]
    const hard = sheet.has(id) || id === M.Concrete || id === M.Stone
    const size = Math.cbrt(body.mass)*-body.vy*(hard ? 0.043 : 0.066)
    if (size < 2) return false
    const r = Math.min(7,Math.round(size)), cut = []
    for (let b=y-r; b<=y+1; b++) for (let c=z-r; c<=z+r; c++) for (let a=x-r; a<=x+r; a++) {
      if (!this.get(a,b,c) || this.marks[index(a,b,c)] === 3) continue
      if ((x-a)**2+(z-c)**2+1.5*(y-b)**2 > r*r*(0.78+this.random()*0.22)) continue
      const material = this.get(a,b,c)
      this.set(a,b,c,0)
      cut.push(index(a,b,c))
      if (cut.length <= 6 || cut.length%12 === 0) this.chip(a,b,c,material,[0,1,0],3)
    }
    if (!cut.length) return false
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
    const seam = low+.42*(high-low)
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
    return {...b,voxels,contacts:voxels,mass,split:true,
      x:b.x+dx,y:b.y+dy,z:b.z+dz,
      vx:b.vx+dx*kick,vy:b.vy*.48,vz:b.vz+dz*kick,
      wx:b.wx+dz*kick,wz:b.wz-dx*kick}
  }

  land(body,player) {
    // At impact the section crumples into rubble. Deposit from the bottom
    // up, letting fast impacts scatter material down steep faces. This keeps
    // a dropped pillar from simply rebuilding itself standing upright.
    const r = rotation(body)
    const cells = body.voxels.map(v => [
      Math.floor((body.x + dot(r,0,v))*SCALE),
      Math.floor((body.y + dot(r,3,v))*SCALE),
      Math.floor((body.z + dot(r,6,v))*SCALE), v[3],
    ])
    cells.sort((a,b) => a[1]-b[1])
    const energy = Math.min(1,Math.abs(body.vy)/11)
    const spread = Math.min(19,Math.round((0.6+energy)*Math.cbrt(cells.length)))
    const chipChance = Math.min(.09,22/cells.length)
    const point = [body.x,Math.max(.15,(cells[0][1]+1)/SCALE),body.z]
    for (let [x,y,z,id] of cells) {
      if (!inside(x,y,z)) continue
      // Power is severed on impact. Landed pieces of signs and fixtures
      // keep their glass/metal response without lighting the pile.
      if (id === M.Glow) id = M.Glass
      else if (id === M.Lamp || id === M.Tail) id = M.Tin
      const startX = x, startZ = z, height = Math.min(HEIGHT-1,y+3)
      while (y > 0 && !this.get(x,y-1,z)) y--
      while (y <= height && this.get(x,y,z)) y++
      // Try two ballistic landings per cell. Prefer lower landing sites,
      // but never spill through the far side of a wall. Short falls retain
      // more of their silhouette than sections dropped from the roof.
      for (let toss=0; toss<2 && spread>1; toss++) {
        const dx = Math.round((2*this.random()-1)*spread)
        const dz = Math.round((2*this.random()-1)*spread)
        const a = startX+dx, c = startZ+dz
        if (!inside(a,height,c) || this.get(a,height,c)) continue
        const steps = Math.max(Math.abs(dx),Math.abs(dz))
        let t = 1
        for (; t<steps; t++) {
          if (this.get(startX+Math.round(dx*t/steps),height,startZ+Math.round(dz*t/steps))) break
        }
        if (t<steps) continue
        let landing = height
        while (landing && !this.get(a,landing-1,c)) landing--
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
          if (!inside(i,y,j) || this.get(i,y,j) || this.get(i,y-1,j) || this.get(i,y-2,j)) continue
          x = i
          z = j
          while (y > 0 && !this.get(x,y-1,z)) y--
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
    this.onImpact?.(point,cells[0][3],cells.length)
  }
}

// Row-major Rx Ry Rz, matching the engine's default XYZ Euler order.
function rotation({rx,ry,rz}) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry)
  const e = Math.cos(rz), f = Math.sin(rz)
  return [c*e,-c*f,d, a*f+b*d*e,a*e-b*d*f,-b*c, b*f-a*d*e,b*e+a*d*f,a*c]
}

const dot = (r,i,v) => r[i]*v[0] + r[i+1]*v[1] + r[i+2]*v[2]
