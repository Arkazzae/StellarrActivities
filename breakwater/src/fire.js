import { M, foliage } from './materials.js'
import { SCALE } from './world.js'

// Gameplay timings in seconds. Omitted palette entries (steel, glass,
// brickwork, the quay, etc.) cannot join a burning patch.
const lifetime = new Map([
  ...foliage.map(id=>[id,1.5]), [M.Birch,4],
  [M.Grass,1.25], [M.Leaf,1.5], [M.Pine,1.75], [M.Moss,1.5],
  [M.Wood,3.5], [M.Plank,3], [M.Timber,4.25], [M.Bark,4],
  [M.Red,3], [M.RedDark,3], [M.RedLight,3], [M.Cream,3], [M.White,3],
  [M.Teal,3.75], [M.TealDark,3.75], [M.TealLight,3.75],
])
const limit = 110, interval = 0.25
const sides = [[0,1,0],[1,0,0],[0,0,-1],[-1,0,0],[0,0,1],[0,-1,0]]

// A stable variation per cell, independent of the debris random stream.
function mix(key) {
  const x = Math.imul(key ^ (key >>> 16),0x45d9f3b)
  return (x ^ (x >>> 16)) >>> 0
}

function exposed(world,x,y,z) {
  return !world.get(x,y+1,z) || !world.get(x-1,y,z) || !world.get(x+1,y,z) ||
    !world.get(x,y,z-1) || !world.get(x,y,z+1) || ((y>0 || world.earth) && !world.get(x,y-1,z))
}

export class Fire {
  cells = []
  active = new Set()
  damp = new Map()
  tick = 0
  elapsed = 0

  constructor(world) {
    this.world = world
  }

  reset() {
    this.cells.length = 0
    this.active.clear()
    this.damp.clear()
    this.elapsed = this.tick = 0
  }

  ignite(hit) {
    if (!hit || this.cells.length >= limit) return false
    const n = hit.normal ?? [0,0,0]
    const [x,y,z] = hit.point.map((v,k) => Math.floor(v*SCALE-0.01*n[k]))
    const id = this.world.get(x,y,z)
    if (!id || this.active.has(this.world.index(x,y,z))) return false
    if (lifetime.has(id)) return this.add(x,y,z,id)
    // A hit on trim may catch the adjacent siding. Never reach through a
    // wall to start a patch on its hidden side.
    for (let distance = 1; distance <= 4; distance++) {
      for (let a=-2; a<=2; a++) for (let b=-2; b<=2; b++) for (let c=-2; c<=2; c++) {
        if (a*a+b*b+c*c !== distance || a*n[0]+b*n[1]+c*n[2] < 0) continue
        if (this.add(x+a,y+b,z+c,this.world.get(x+a,y+b,z+c))) return true
      }
    }
    return false
  }

  add(i,j,k,id) {
    const duration = lifetime.get(id)
    if (!duration || this.cells.length >= limit) return false
    const key = this.world.index(i,j,k)
    if (this.active.has(key) || this.damp.has(key) || !exposed(this.world,i,j,k)) return false
    this.active.add(key)
    this.cells.push({
      x:(i+0.5)/SCALE, y:(j+0.5)/SCALE, z:(k+0.5)/SCALE, age:0, heat:0.35,
      i,j,k,key,id, life:duration+0.25*(mix(key)%3),
    })
    return true
  }

  extinguish(point,radius) {
    const [x,y,z] = point
    let count = 0, keep = 0
    for (const cell of this.cells) {
      if ((cell.x-x)**2 + (cell.y-y)**2 + (cell.z-z)**2 <= radius*radius) {
        this.damp.set(cell.key,this.tick+10)
        this.active.delete(cell.key)
        count++
      } else this.cells[keep++] = cell
    }
    this.cells.length = keep
    return count
  }

  // A cut, falling roof or fresh pile of rubble can invalidate an emitter
  // between spread ticks. Never leave fire suspended in a new opening.
  prune() {
    let keep = 0
    for (const cell of this.cells) {
      if (this.world.get(cell.i,cell.j,cell.k) === cell.id && exposed(this.world,cell.i,cell.j,cell.k)) {
        this.cells[keep++] = cell
      } else this.active.delete(cell.key)
    }
    this.cells.length = keep
  }

  spread(cell) {
    const start = mix(cell.key+this.tick)%sides.length
    for (let n=0; n<sides.length; n++) {
      const [dx,dy,dz] = sides[(start+n)%sides.length]
      const i = cell.i+dx, j = cell.j+dy, k = cell.k+dz
      if (this.add(i,j,k,this.world.get(i,j,k))) return
    }
  }

  update() {
    this.tick++
    for (const [key,end] of this.damp) if (end <= this.tick) this.damp.delete(key)
    const cut = [], spent = []
    let keep = 0
    for (const cell of this.cells) {
      if (cell.age+1e-8 >= cell.life) {
        this.world.set(cell.i,cell.j,cell.k,M.Air)
        this.active.delete(cell.key)
        cut.push(cell.key)
        spent.push(cell)
      } else {
        if (cell.id !== M.Black && cell.age >= cell.life*0.36) {
          this.world.set(cell.i,cell.j,cell.k,M.Black)
          cell.id = M.Black
        }
        this.cells[keep++] = cell
      }
    }
    this.cells.length = keep
    if (cut.length) {
      this.world.release(cut.filter(i=>i>=0),[0,1,0])
      this.prune()
      this.onBurn?.(cut.length)
    }

    // Visit patches in a changing order so one large island cannot always
    // claim the available slots. Newly created cells wait for a later tick.
    const count = this.cells.length
    for (let n=0; n<count && this.cells.length < limit; n++) {
      const cell = this.cells[(n+this.tick*17)%count]
      if (cell.age >= 0.4 && (mix(cell.key)+this.tick)%2 === 0) this.spread(cell)
    }
    // A disappearing outer layer can reveal the previously buried interior.
    for (const cell of spent) {
      if (this.cells.length >= limit) break
      this.spread(cell)
    }
  }

  step(dt) {
    if (!this.cells.length && !this.damp.size) return
    this.prune()
    // Animate heat at the game rate but batch structural edits and mesh
    // invalidation into four updates per second.
    while (dt > 1e-9) {
      const delta = Math.min(dt,interval-this.elapsed)
      this.elapsed += delta
      dt -= delta
      for (const cell of this.cells) {
        cell.age += delta
        const remaining = Math.max(0,cell.life-cell.age)
        cell.heat = Math.min(1,0.35+cell.age*1.6,0.15+remaining*1.8)
      }
      if (this.elapsed >= interval-1e-9) {
        this.elapsed = 0
        this.update()
      }
    }
  }
}
