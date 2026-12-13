import { M } from './materials.js'

// Distance to a surviving column, in thirds of a cell. Two directional
// sweeps account for both straight and diagonal paths across the slab.
function spans(columns,w,d) {
  const dist = new Uint16Array(w*d)
  for (let z=0, i=0; z<d; z++) for (let x=0; x<w; x++,i++) {
    if (columns[i]) continue
    let best = 4000
    if (x) best = dist[i-1]+3
    if (z) {
      best = Math.min(best,dist[i-w]+3)
      if (x) best = Math.min(best,dist[i-w-1]+4)
      if (x+1<w) best = Math.min(best,dist[i-w+1]+4)
    }
    dist[i] = best
  }
  for (let z=d-1, i=dist.length-1; z>=0; z--) for (let x=w-1; x>=0; x--,i--) {
    if (!dist[i]) continue
    let best = dist[i]
    if (x+1<w) best = Math.min(best,dist[i+1]+3)
    if (z+1<d) {
      best = Math.min(best,dist[i+w]+3)
      if (x) best = Math.min(best,dist[i+w-1]+4)
      if (x+1<w) best = Math.min(best,dist[i+w+1]+4)
    }
    dist[i] = best
  }
  return dist
}

const trim = new Set([M.Glass,M.Glow,M.Lamp,M.Grass,M.Leaf,M.Pine])
const bay = 16

// A storey records its original clear spans. This is important for open
// loading bays, wide windows and long roofs that were designed that way.
export class Structure {
  floors = []
  panels = []
  changed = new Set()

  constructor(size) {
    this.size = size
  }

  building(world,x,y,z,w,h,d,decks) {
    const failed = new Uint16Array(Math.ceil(w/bay)*Math.ceil(d/bay)).fill(y+h)
    let base = y
    for (const deck of decks) {
      const original = new Uint8Array(w*d)
      let total = 0
      for (let k=0; k<d; k++) for (let i=0; i<w; i++) {
        let j = base
        for (; j<deck; j++) {
          const id = world.get(x+i,j,z+k)
          if (!id || trim.has(id)) break
        }
        if (j === deck) {
          original[i+k*w] = 1
          total++
        }
      }
      if (total) this.floors.push({
        x,z,w,d,base,deck,top:y+h,original,total,failed,
        columns:original.slice(), initial:spans(original,w,d), lost:0, lowest:deck,
      })
      base = deck+1
    }
  }

  reset(clear) {
    this.panels.length = 0
    this.changed.clear()
    if (clear) this.floors.length = 0
    for (const floor of this.floors) {
      floor.failed.fill(floor.top)
      floor.columns.set(floor.original)
      floor.lost = 0
      floor.lowest = floor.deck
    }
  }

  // Register each severed column once, whether the change came from a
  // player, a vehicle, a fire or an impact from another floor.
  damage(cut) {
    if (!this.floors.length) return
    const size = this.size
    for (const i of cut) {
      const x = i%size, z = (i/size|0)%size, y = i/(size*size)|0
      for (const f of this.floors) {
        if (y<f.base || y>=f.deck || x<f.x || x>=f.x+f.w || z<f.z || z>=f.z+f.d) continue
        const local = x-f.x+(z-f.z)*f.w
        if (!f.columns[local]) continue
        f.columns[local] = 0
        f.lost++
        f.lowest = Math.min(f.lowest,y)
        if (f.lost >= Math.min(28,Math.max(2,f.total*0.38))) this.changed.add(f)
      }
    }
  }

  evaluate() {
    for (const f of this.changed) {
      const {x,z,w,d} = f
      const now = spans(f.columns,w,d)
      const severe = f.lost >= f.total*0.65
      // Fail a bay only after a substantial *increase* in unsupported span.
      // Weight the nearest side of the bay as well as its centre.
      for (let v=0; v<d; v+=bay) for (let u=0; u<w; u+=bay) {
        const slot = u/bay + (v/bay)*Math.ceil(w/bay)
        const top = f.failed[slot]
        if (top <= f.base) continue
        const endX = Math.min(w,u+bay), endZ = Math.min(d,v+bay)
        let outside = 0
        for (let k=v; k<endZ; k++) for (let i=u; i<endX; i++) {
          const at = i+k*w
          if (now[at] >= (severe ? 27 : 48) && now[at]-f.initial[at] >= (severe ? 19 : 37)) outside++
        }
        if (outside < (endX-u)*(endZ-v)*0.1) continue
        // A crack propagates up through the stack, one section at a time.
        // Leave the undamaged feet of supports and the neighbouring bays.
        f.failed[slot] = f.base
        const bottom = Math.max(f.base+1,Math.min(f.lowest+3,f.deck-2))
        for (let j=bottom; j<top; j+=2*bay) {
          this.panels.push({x:x+u,y:j,z:z+v,endX:x+endX,endZ:z+endZ,endY:Math.min(j+2*bay,top)})
        }
      }
    }
    if (this.changed.size) this.panels.sort((a,b) => b.y-a.y)
    this.changed.clear()
  }

  // Until a part can enter the simulation it remains in the editable
  // voxel field. An earlier collapse may already have taken part of it.
  take(world) {
    const {size} = this, cells = []
    const {x,y,z,endX,endY,endZ} = this.panels.pop()
    for (let j=y; j<endY; j++) for (let k=z; k<endZ; k++) {
      let i = x+size*(k+j*size)
      for (let a=x; a<endX; a++,i++) if (!world.marks[i] && world.data[i]) cells.push(i)
    }
    return cells
  }
}
