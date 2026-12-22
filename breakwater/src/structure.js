import { M, foliage, density } from './materials.js'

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

const trim = new Set([M.Glass,M.Glow,M.Lamp,M.Grass,M.Leaf,M.Pine,...foliage])
const bay = 16

// Relative bending resistance, independent of mass. A steel girder adds
// weight to the floor below but can also carry a longer span of its own.
const strength = new Float32Array(256).fill(1)
strength[M.Steel] = 2.6
strength[M.Iron] = 2
strength[M.Concrete] = 1.55
strength[M.Stone] = 1.25
strength[M.Timber] = 1.1
strength[M.Wood] = .8
strength[M.Plank] = .7
strength[M.Tin] = strength[M.Roof] = .55
for (const id of trim) strength[id] = .15

// Measure only bays whose lever arm actually grew. The short apron around
// the bay shares heavy walls between the plates on either side. Read the
// live field so a roof removed before its supports no longer bears on them.
function loading(f,u,v,endX,endZ,data,width,plane) {
  let remaining = 0, reserve = 0, lost = 0, lowest = f.deck
  const limitX = Math.min(f.w,endX+bay), limitZ = Math.min(f.d,endZ+bay)
  for (let k=Math.max(0,v-bay); k<limitZ; k++) {
    for (let i=Math.max(0,u-bay); i<limitX; i++) {
      const at = i+k*f.w
      if (f.columns[at]) {
        reserve += strength[f.columns[at]]
        remaining++
      } else if (f.original[at]) {
        lowest = Math.min(lowest,f.cuts[at]-1)
        lost++
      }
    }
  }
  // Scattered nicks in distant walls must not combine into one failure.
  if (lost < Math.min(14,Math.max(2,f.total*.3)) && f.lost < f.total*.65) return null
  const a = Math.max(0,u-4), b = Math.max(0,v-4)
  const w = Math.min(f.w,endX+4)-a, d = Math.min(f.d,endZ+4)-b
  let mass = 0, stiffness = 0
  for (let y=f.deck; y<f.top; y++) {
    for (let k=0; k<d; k++) {
      const start = f.x+a+(f.z+b+k)*width+y*plane
      for (let i=start; i<start+w; i++) {
        const id = data[i]
        if (!id) continue
        mass += density[id]
        if (y===f.deck) stiffness += strength[id]
      }
    }
  }
  if (!mass) return null
  // Bending demand grows with load times span squared. Keep some reserve
  // for trusses and pitched roofs whose deck plane is mostly empty.
  const slab = Math.max(.55,stiffness/(w*d))
  const posts = remaining ? reserve/remaining : 1
  const loss = lost/Math.max(1,lost+remaining)
  const load = (.65+mass/(4*w*d))*(1+.7*loss)
  const capacity = slab*(.65+.35*posts)
  const span = Math.max(7,18*Math.sqrt(capacity/load))
  const bottom = lowest<0 ? 0 : Math.max(f.base+1,Math.min(lowest+2,f.deck-2))
  return {span,bottom}
}

// The same stepped fracture line belongs to both adjacent pieces. Assign
// each column to one side only, even when two cracks meet at a corner.
const offset = i => (Math.imul(i>>1,0x9e3779b1)>>>16)%5-2

// A storey records its original clear spans. This is important for open
// loading bays, wide windows and long roofs that were designed that way.
export class Structure {
  floors = []
  panels = []
  changed = new Set()

  constructor(size,depth) {
    this.depth = depth
    this.size = size
    this.plane = size*depth
    this.columns = Math.ceil(size/32)
    this.byChunk = []
  }

  building(world,x,y,z,w,h,d,decks) {
    this.data = world.data
    // Each footprint can break at a different storey. A later crack lower
    // down stops at the bottom of the portion already scheduled to fall.
    const failed = new Uint8Array(w*d).fill(y+h)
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
          original[i+k*w] = world.get(x+i,(base+deck)>>1,z+k)
          total++
        }
      }
      if (total) {
        const floor={
          x,z,w,d,base,deck,top:y+h,original,total,failed,
          columns:original.slice(), initial:spans(original,w,d), lost:0,
        }
        this.floors.push(floor)
        // A bore can cross thousands of cells in one tick. Keep only the
        // storeys overlapping each 32-cell footprint, in registration order.
        const lastX=Math.min(this.size-1,x+w-1)>>5, lastZ=Math.min(this.depth-1,z+d-1)>>5
        for (let k=Math.max(0,z)>>5;k<=lastZ;k++) for (let i=Math.max(0,x)>>5;i<=lastX;i++) {
          const bucket=this.byChunk[i+k*this.columns] ??= []
          bucket.push(floor)
        }
      }
      base = deck+1
    }
  }

  reset(clear) {
    this.panels.length = 0
    this.changed.clear()
    if (clear) this.floors.length = this.byChunk.length = 0
    for (const floor of this.floors) {
      floor.failed.fill(floor.top)
      floor.columns.set(floor.original)
      floor.cuts?.fill(0)
      floor.lost = 0
    }
  }

  // Register each severed column once. The top layer of excavatable soil
  // carries the storey at y=0 and has linear indices in [-plane,0).
  damage(cut) {
    if (!this.floors.length) return
    const {size,plane} = this
    for (const i of cut) {
      if (i < -plane) continue
      const y = Math.floor(i/plane), flat = i-y*plane
      const x = flat%size, z = flat/size|0
      const floors=this.byChunk[(x>>5)+(z>>5)*this.columns]
      if (!floors) continue
      for (const f of floors) {
        if (Math.max(0,y)<f.base || y>=f.deck || x<f.x || x>=f.x+f.w || z<f.z || z>=f.z+f.d) continue
        const local = x-f.x+(z-f.z)*f.w
        if (!f.original[local]) continue
        f.cuts ??= new Uint8Array(f.w*f.d)
        if (!f.columns[local] && f.cuts[local]<=y+1) continue
        if (f.columns[local]) f.lost++
        f.cuts[local] = y+1
        f.columns[local] = 0
        if (f.lost >= Math.min(20,Math.max(2,f.total*.32))) this.changed.add(f)
      }
    }
  }

  evaluate() {
    // Lower levels claim the overlapping part of a vertical stack first,
    // independently of the order in which the damaged cells were listed.
    for (const f of [...this.changed].sort((a,b)=>a.deck-b.deck)) {
      const {x,z,w,d} = f
      const now = spans(f.columns,w,d)
      const cols = Math.ceil(w/bay), rows = Math.ceil(d/bay)
      const patches = new Array(cols*rows)
      for (let v=0; v<d; v+=bay) nextBay: for (let u=0; u<w; u+=bay) {
        const endX = Math.min(w,u+bay), endZ = Math.min(d,v+bay)
        let load
        for (let k=v; k<endZ; k++) for (let i=u; i<endX; i++) {
          const at = i+k*w, extra = now[at]-f.initial[at]
          if (f.failed[at]<=f.deck || extra<12 || now[at]<18) continue
          // Incremental bending moment, capped for small changes to very
          // long designed spans. Distances are still in thirds of a cell.
          const arm = Math.min(extra*1.5,Math.sqrt(extra*(now[at]+f.initial[at])))/3
          if (arm<5.5) continue
          if (!load) {
            load = loading(f,u,v,endX,endZ,this.data,this.size,this.plane)
            if (!load) continue nextBay
          }
          const stress = arm/load.span
          // A small variation at the edge roughens the crack, without
          // changing which concentrated loads can start a fracture.
          if (arm+.4*offset(x+i+43*(z+k)) < .82*load.span) continue
          const a = Math.max(0,Math.min(cols-1,(i+offset(z+k))>>4))
          const b = Math.max(0,Math.min(rows-1,(k+offset(x+i))>>4))
          const patch = patches[a+b*cols] ??= {indices:[],peak:0,sum:0,over:0,bottom:f.deck}
          patch.indices.push(at)
          patch.bottom = Math.min(patch.bottom,load.bottom)
          patch.peak = Math.max(patch.peak,stress)
          patch.sum += stress
          if (stress>=1) patch.over++
        }
      }
      for (const patch of patches) {
        if (!patch || patch.over<4) continue
        const {indices,bottom,peak,sum} = patch
        const ceiling = new Uint8Array(indices.length)
        let top = bottom
        for (let i=0; i<indices.length; i++) {
          const at = indices[i]
          ceiling[i] = f.failed[at]
          top = Math.max(top,ceiling[i])
          f.failed[at] = bottom
          indices[i] = x+at%w + (z+Math.floor(at/w))*this.size
        }
        const severity = peak+sum/indices.length
        for (let y=bottom; y<top; y+=2*bay) {
          this.panels.push({indices,ceiling,y,endY:Math.min(y+2*bay,top),severity,stage:y-bottom})
        }
      }
    }
    // Fail overloaded supports before marginal ones, then work up each
    // storey. Identical damage sets must agree even if delivered backwards.
    this.panels.sort((a,b) => b.stage-a.stage || a.severity-b.severity || b.y-a.y || b.indices[0]-a.indices[0])
    this.changed.clear()
  }

  // Until a part can enter the simulation it remains in the editable
  // voxel field. An earlier collapse may already have taken part of it.
  take(world) {
    const cells = []
    const {indices,ceiling,y,endY} = this.panels.pop()
    for (let j=y; j<endY; j++) for (let a=0; a<indices.length; a++) {
      if (j>=ceiling[a] || (!j && !world.earth?.open.has(indices[a]))) continue
      const i = indices[a]+j*this.plane
      if (!world.marks[i] && world.data[i]) cells.push(i)
    }
    return cells
  }
}
