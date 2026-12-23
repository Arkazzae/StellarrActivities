import { hash } from './lattice.js'
import { RUBBLE } from './structure.js'
import { density } from './materials.js'

const SCALE = 8, GRAVITY = 10
const downhill = [[1,0],[0,1],[-1,0],[0,-1]]
const BATCH = 420

// Crushed material pours out of a collapse as single cells. A cell lands
// when its fall would have ended, then rolls to a lower neighbour. Rubble
// loads the floor below but never holds a building up.
export class Rubble {
  due = new Map()
  waiting = []
  ticks = 0
  constructor(world) { this.world=world }

  get pending() {
    let n=this.waiting.length
    for (const list of this.due.values()) n+=list.length
    return n
  }

  add(x,y,z,id,rate) {
    const {world:w}=this
    if (y<0) y=0
    if (!w.inside(x,y,z)) return
    let low=y
    while (low>0 && !w.data[w.index(x,low-1,z)]) low--
    const at=this.ticks+1+Math.ceil(Math.sqrt(2*(y-low)/SCALE/GRAVITY)*rate)
    if (!this.due.has(at)) this.due.set(at,[])
    this.due.get(at).push(x,y,z,id)
  }

  // A pile whose footing was removed slides down cell by cell.
  disturb(i,rate) {
    const {world:w}=this, {data,marks,plane,width}=w
    for (let j=i+plane; j<data.length && marks[j]===RUBBLE; j+=plane) {
      const x=j%width, y=Math.floor(j/plane), z=(j%plane-x)/width, id=data[j]
      marks[j]=0
      w.put(j,x,y,z,0)
      this.add(x,y,z,id,rate)
    }
  }

  step(player) {
    const list=this.due.get(++this.ticks)
    if (list) {
      this.due.delete(this.ticks)
      for (const v of list) this.waiting.push(v)
    }
    const n=Math.min(this.waiting.length,4*BATCH)
    if (!n) return
    for (let k=0; k<n; k+=4) this.settle(this.waiting[k],this.waiting[k+1],this.waiting[k+2],this.waiting[k+3],player)
    this.waiting.splice(0,n)
  }

  settle(x,y,z,id,player) {
    const {world:w}=this, bottom=w.earth ? 1-w.earth.depth : 0
    const solid=(a,b,c)=>w.get(a,b,c)
    let lift=0
    while (solid(x,y,z) && lift++<5) y++
    if (lift>5 || y>=w.data.length/w.plane) return
    while (y>bottom && !solid(x,y-1,z)) y--
    const start=hash(x+z*4099+this.ticks)
    for (let roll=0; roll<9; roll++) {
      let moved=false
      for (let k=0; k<4; k++) {
        const [dx,dz]=downhill[(k+start+roll)&3], a=x+dx, c=z+dz
        if (!w.inside(a,Math.max(0,y),c) || !w.onLand((a+.5)/SCALE,(c+.5)/SCALE) || solid(a,y,c) || solid(a,y-1,c)) continue
        if (y-1<=bottom || (roll<4 && solid(a,y-2,c) && (start>>roll&1))) continue
        x=a; z=c; y--
        while (y>bottom && !solid(x,y-1,z)) y--
        moved=true
        break
      }
      if (!moved) break
    }
    if (!w.onLand((x+.5)/SCALE,(z+.5)/SCALE) || w.reserved?.(x,y,z)) return
    if (player && Math.abs((x+.5)/SCALE-player.x)<.4 && Math.abs((z+.5)/SCALE-player.z)<.4 &&
      y/SCALE<player.y+player.height && (y+1)/SCALE>player.y) return
    if (y<0) return w.set(x,y,z,id)
    const i=w.index(x,y,z)
    w.put(i,x,y,z,id)
    w.marks[i]=RUBBLE
    // The first solid cell under the pile belongs to the floor it rests on.
    let j=i-w.plane
    while (j>=0 && w.marks[j]===RUBBLE) j-=w.plane
    if (j>=0) w.structure.weight(j,density[id])
  }
}
