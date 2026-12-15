import { M } from './materials.js'

// Grow fragments along the connected solid. A low cost carries a fracture
// region farther along an intact member. At a joint the wave slows down,
// so cracks tend to run between materials instead of across the reinforcement.
const cost = new Uint8Array(256).fill(5)
for (const id of [M.Iron,M.Steel,M.Timber]) cost[id]=2
for (const id of [M.Tin,M.Roof,M.Wood,M.Plank]) cost[id]=3
for (const id of [M.Glass,M.Glow,M.Lamp]) cost[id]=8

// Integer noise keeps fracture placement independent of traversal order and
// the gameplay random stream, including during network replay.
function mix(i) {
  i = Math.imul(i ^ i>>>16, 0x7feb352d)
  i = Math.imul(i ^ i>>>15, 0x846ca68b)
  return (i ^ i>>>16) >>> 0
}

// Only the active search may borrow marks 4..255. Marks 1..3 belong to
// World.connected, including earlier bodies still waiting for a free slot.
const unclaimed=255, first=4, maxParts=200
const budget=8192

function sites(samples, count, flat, width, plane) {
  const anchors=[]
  for (const i of samples) {
    if (i<0) continue
    const x=i%width, y=flat ? 0 : Math.floor(i/plane), z=Math.floor(i%plane/width)
    // Reject closely spaced nuclei. A single pipe or carved-out corner
    // should rarely end up as a separate rigid body.
    if (anchors.some(p=>(p.x-x)**2+(p.y-y)**2+(p.z-z)**2 < (flat?81:196))) continue
    anchors.push({i,x,y,z})
    if (anchors.length===count) break
  }
  return anchors
}

export function* partition(world, region, normal, cohesion=1) {
  if (!region.length) return []
  const {data,marks,plane,width,depth}=world
  const samples=new Int32Array(Math.min(maxParts*8,Math.ceil(region.length/96))).fill(-1)
  let min=Infinity, max=-1, remaining=budget
  for (const i of region) {
    marks[i]=unclaimed
    const y=Math.floor(i/plane)
    min=Math.min(min,y)
    max=Math.max(max,y)
    // A small fixed pool of distributed candidates, no sort of all voxels.
    const k=mix(i)%samples.length
    if (samples[k]<0 || mix(i+1)<mix(samples[k]+1)) samples[k]=i
    if (!--remaining) { yield; remaining=budget }
  }
  const flat=max-min<16
  const count=Math.max(1,Math.min(maxParts,Math.round(region.length/(cohesion*(flat?800:1950)))))
  const parts=[]
  // All edge weights are integers in [2,16]. A short circular queue
  // therefore visits competing fronts in distance order without a heap.
  const fronts=Array.from({length:17},()=>[])
  let time=0, pending=0
  function enqueue(i,label,delay) {
    fronts[(time+delay)%fronts.length].push(i,label)
    pending++
  }
  function seed(i) {
    const label=first+parts.length
    parts.push({cells:[],normal,y:max})
    enqueue(i,label,0)
  }
  for (const p of sites(samples,count,flat,width,plane)) seed(p.i)

  function edges(i,visit,label) {
    const x=i%width, z=Math.floor(i%plane/width)
    if (x) visit(i,i-1,label)
    if (x+1<width) visit(i,i+1,label)
    if (z) visit(i,i-width,label)
    if (z+1<depth) visit(i,i+width,label)
    if (!flat) {
      visit(i,i-plane,label)
      visit(i,i+plane,label)
    }
  }
  function spread(i,j,label) {
    if (marks[j]!==unclaimed) return
    const base=data[i]===data[j] ? cost[data[i]] : 13
    enqueue(j,label,base+(mix(i+j)&3))
  }

  let owned=0, cursor=0
  while (owned<region.length) {
    // A disconnected island has no path to a seed. Give it its own
    // body rather than losing its cells or bridging empty space.
    if (!pending) {
      while (cursor<region.length && marks[region[cursor]]!==unclaimed) cursor++
      if (cursor===region.length) break
      seed(region[cursor])
    }
    const queue=fronts[time%fronts.length]
    for (let k=0;k<queue.length;k+=2) {
      pending--
      const i=queue[k], label=queue[k+1]
      if (marks[i]!==unclaimed) continue
      const part=parts[label-first]
      // Fracture a thin deck through its thickness. The free plate can
      // fall without catching a slice of the same slab immediately below.
      let lo=i, hi=i
      if (flat) {
        while (marks[lo-plane]===unclaimed) lo-=plane
        while (marks[hi+plane]===unclaimed) hi+=plane
      }
      part.y=Math.min(part.y,Math.floor(lo/plane))
      for (let cell=lo;cell<=hi;cell+=plane) {
        marks[cell]=label<unclaimed ? label : 3
        part.cells.push(cell)
        owned++
        edges(cell,spread,label)
        if (!--remaining) { yield; remaining=budget }
      }
    }
    queue.length=0
    time++
  }

  // Absorb a small isolated trim fragment into the piece with which it
  // shares the most faces. Only adjoining pieces may ever be combined.
  const contact=new Uint16Array(parts.length)
  function vote(i,j,label) {
    const other=marks[j]
    if (other>=first && other!==label) contact[other-first]++
  }
  for (let k=0;k<parts.length && first+k<unclaimed;k++) {
    const piece=parts[k]
    if (!piece.cells.length || piece.cells.length>=64) continue
    contact.fill(0)
    for (const i of piece.cells) edges(i,vote,k+first)
    let best=-1
    for (let j=0;j<contact.length;j++) {
      if (contact[j] && (best<0 || contact[j]>contact[best])) best=j
    }
    if (best<0) continue
    const target=parts[best]
    for (const i of piece.cells) marks[i]=first+best
    target.cells.push(...piece.cells)
    target.y=Math.min(target.y,piece.y)
    piece.cells.length=0
  }
  for (const i of region) {
    marks[i]=3
    if (!--remaining) { yield; remaining=budget }
  }
  return parts.filter(p=>p.cells.length).sort((a,b)=>b.y-a.y)
}
