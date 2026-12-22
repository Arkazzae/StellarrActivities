import { M, foliage } from './materials.js'
import { CHUNK, SCALE } from './world.js'

// Gameplay timings in seconds. Omitted palette entries (steel, glass,
// brickwork, the quay, etc.) cannot join a burning patch.
const lifetime = new Map([
  ...foliage.map(id=>[id,1.5]), [M.Birch,4],
  [M.Grass,1.25], [M.Leaf,1.5], [M.Pine,1.75], [M.Moss,1.5],
  [M.Wood,3.5], [M.Plank,3], [M.Timber,4.25], [M.Bark,4],
  [M.Red,3], [M.RedDark,3], [M.RedLight,3], [M.Cream,3], [M.White,3],
  [M.Teal,3.75], [M.TealDark,3.75], [M.TealLight,3.75],
])
// Every burning chunk gets one update per quarter second, staggered across
// 20 slots. The clock, neighbours and population limits are independent
// of camera position, GPU timing and the local graphics preset.
export const fireCapacity=24576, patchCapacity=256
const slots=20, frequency=slots*4, metres=CHUNK/SCALE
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
  patches = new Map()
  batches = Array.from({length:slots},()=>new Set())
  active = new Set()
  damp = new Map()
  changed = new Set()
  underground = new Set()
  tick = 0
  elapsed = 0

  constructor(world) {
    this.world = world
  }

  // Snapshots are for inspection and replay checks. Neither the simulation
  // nor the renderer needs to concatenate the whole map during a frame.
  get cells() {
    return Array.from(this.patches.values()).flat()
  }

  get round() { return Math.floor(this.tick/slots) }

  reset() {
    this.patches.clear()
    for(const batch of this.batches) batch.clear()
    this.active.clear()
    this.damp.clear()
    this.changed.clear()
    this.underground.clear()
    this.world.fireChanges=null
    this.elapsed = this.tick = 0
  }

  ignite(hit) {
    if (!hit || this.active.size >= fireCapacity) return false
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
    const duration=lifetime.get(id)
    if (!duration || this.active.size>=fireCapacity) return false
    const chunk=this.world.chunk(i,j,k)
    let cells=this.patches.get(chunk)
    if(cells?.length>=patchCapacity) return false
    const key=this.world.index(i,j,k)
    if(this.active.has(key) || this.damp.has(key) || !exposed(this.world,i,j,k)) return false
    if(!cells) {
      this.world.fireChanges=this.changed
      this.patches.set(chunk,cells=[])
      if(chunk<0) this.underground.add(chunk)
      this.batches[mix(chunk)%slots].add(chunk)
    }
    this.active.add(key)
    cells.push({
      x:(i+.5)/SCALE,y:(j+.5)/SCALE,z:(k+.5)/SCALE, age:0,heat:.35,
      i,j,k,key,id, born:this.tick, life:duration+.25*(mix(key)%3),
    })
    return true
  }

  remove(chunk) {
    this.patches.delete(chunk)
    this.underground.delete(chunk)
    this.batches[mix(chunk)%slots].delete(chunk)
    if (!this.patches.size) this.world.fireChanges=null
  }

  extinguish(point,radius) {
    const [x,y,z]=point
    let count=0
    const bottom=-Math.ceil((this.world.earth?.depth ?? 0)/CHUNK)
    // A nozzle touches only a few chunks even during a city-wide fire.
    for(let i=Math.max(0,Math.floor((x-radius)/metres));i<=Math.floor((x+radius)/metres) && i<this.world.columns;i++)
      for(let k=Math.max(0,Math.floor((z-radius)/metres));k<=Math.floor((z+radius)/metres) && k<this.world.rows;k++)
        for(let j=Math.max(bottom,Math.floor((y-radius)/metres));j<=Math.floor((y+radius)/metres);j++) {
          const chunk=i+k*this.world.columns+j*this.world.layer
          const cells=this.patches.get(chunk)
          if(!cells) continue
          let keep=0
          for(const cell of cells) {
            if((cell.x-x)**2+(cell.y-y)**2+(cell.z-z)**2<=radius*radius) {
              this.damp.set(cell.key,this.tick+10*slots)
              this.active.delete(cell.key)
              count++
            } else cells[keep++]=cell
          }
          cells.length=keep
          if(!keep) this.remove(chunk)
        }
    return count
  }

  // Cuts, rubble and falling roofs notify the owning chunk and its face
  // neighbours. Never re-check thousands of untouched fires at 90 Hz.
  prune() {
    for(const chunk of this.changed) {
      const cells=this.patches.get(chunk)
      if(!cells) continue
      let keep=0
      for(const cell of cells) {
        if(this.world.get(cell.i,cell.j,cell.k)===cell.id && exposed(this.world,cell.i,cell.j,cell.k)) {
          cells[keep++]=cell
        } else this.active.delete(cell.key)
      }
      cells.length=keep
      if(!keep) this.remove(chunk)
    }
    this.changed.clear()
  }

  spread(cell) {
    const start = mix(cell.key+this.round)%sides.length
    for (let n=0; n<sides.length; n++) {
      const [dx,dy,dz] = sides[(start+n)%sides.length]
      const i = cell.i+dx, j = cell.j+dy, k = cell.k+dz
      if (this.add(i,j,k,this.world.get(i,j,k))) return
    }
  }

  update() {
    const batch=this.batches[++this.tick%slots]
    if(this.tick%slots===0) {
      for(const [key,end] of this.damp) if(end<=this.tick) this.damp.delete(key)
    }
    if(!batch.size) return
    const spent=[], cut=[]
    for(const chunk of batch) {
      const cells=this.patches.get(chunk)
      let keep=0
      for(const cell of cells) {
        const age=cell.age=(this.tick-cell.born)/frequency
        if(age>=cell.life) {
          this.world.set(cell.i,cell.j,cell.k,M.Air)
          this.active.delete(cell.key)
          if(cell.key>=0) cut.push(cell.key)
          spent.push(cell)
        } else {
          cell.heat=Math.min(1,.35+age*1.6,.15+(cell.life-age)*1.8)
          if(cell.id!==M.Black && age>=cell.life*.36) {
            this.world.set(cell.i,cell.j,cell.k,M.Black)
            cell.id=M.Black
          }
          cells[keep++]=cell
        }
      }
      cells.length=keep
      if(!keep) this.remove(chunk)
    }
    if(cut.length) this.world.release(cut,[0,1,0])
    if(spent.length) this.onBurn?.(spent.length)
    if(this.changed.size) this.prune()

    // Freshly exposed fuel gets the first chance at vacated slots. Visit
    // surviving cells from a different starting point on each pass.
    for(const cell of spent) this.spread(cell)
    for(const chunk of batch) {
      const cells=this.patches.get(chunk), n=cells.length
      for(let k=0;k<n && this.active.size<fireCapacity;k++) {
        const cell=cells[(k+this.round*17)%n]
        if(cell.age>=.4 && (mix(cell.key)+this.round)%2===0) this.spread(cell)
      }
    }
  }

  step(dt) {
    // Tunnels have a separate sparse field. An excavation can remove a
    // burning fixture or expose it through the street without World.set.
    for(const k of this.underground) this.changed.add(k)
    if(this.changed.size) this.prune()
    if(!this.active.size && !this.damp.size) return
    this.elapsed+=dt*frequency
    while(this.elapsed>=1-1e-9) {
      this.elapsed--
      this.update()
    }
  }
}
