// Buildings come apart along the borders of a warped lattice. Each border
// wanders by a few cells, so a fracture is jagged and never follows the
// chunk grid. The noise is integer arithmetic only and repeats every 64 cells,
// which keeps the pieces identical for every player in a room.
export const PITCH = 12
const N = 64, KNOT = 4, PAD = 8

function mix(i) {
  i = Math.imul(i ^ i>>>16, 0x7feb352d)
  i = Math.imul(i ^ i>>>15, 0x846ca68b)
  return (i ^ i>>>16) >>> 0
}
export const hash = mix

const noise = (() => {
  const knots = N/KNOT, table = new Int8Array(N**3)
  const knot = (x,y,z) => mix(x%knots + knots*(z%knots + knots*(y%knots)) + 1)%1000/500-1
  for (let y=0,i=0; y<N; y++) for (let z=0; z<N; z++) for (let x=0; x<N; x++,i++) {
    const a=Math.floor(x/KNOT), b=Math.floor(y/KNOT), c=Math.floor(z/KNOT)
    const u=(x%KNOT)/KNOT, v=(y%KNOT)/KNOT, w=(z%KNOT)/KNOT
    let sum=0
    for (let k=0; k<8; k++) {
      const p=k&1, q=k>>1&1, r=k>>2
      sum+=(p?u:1-u)*(q?v:1-v)*(r?w:1-w)*knot(a+p,b+q,c+r)
    }
    table[i]=Math.round(3.6*sum)
  }
  return table
})()

export class Lattice {
  constructor(width,height,depth,pitch=PITCH) {
    this.pitch=pitch
    const longest=Math.max(width,height,depth)+2*PAD
    this.slab=new Uint16Array(longest)
    for (let i=0; i<longest; i++) this.slab[i]=Math.floor(i/pitch)
    this.columns=this.slab[width+2*PAD-1]+1
    this.rows=this.slab[depth+2*PAD-1]+1
    this.count=this.columns*this.rows*(this.slab[height+2*PAD-1]+1)
  }

  key(x,y,z) {
    const s=this.slab
    const a=s[x+PAD+noise[(x&63) | (z&63)<<6 | (y&63)<<12]]
    const b=s[y+PAD+noise[(x+21&63) | (z+43&63)<<6 | (y+11&63)<<12]]
    const c=s[z+PAD+noise[(x+47&63) | (z+17&63)<<6 | (y+37&63)<<12]]
    return a+this.columns*(c+this.rows*b)
  }
}
