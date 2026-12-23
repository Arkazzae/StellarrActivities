import { stream } from './species.js'
import { TAU } from './body.js'

// The whole ocean follows from its seed and size. Nothing here changes during
// play: features of a chunk can be dropped and computed again at any time.
export const RADIUS=640     // the solo ocean, and the largest map
export const CHUNK=16
export const biomes=['lagoon','kelp','current','vents','deep']
const START=26

export function hash(seed,x,y=0) {
  let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(seed|0,2246822519)
  h=Math.imul(h^h>>>15,2246822507)
  h=Math.imul(h^h>>>13,3266489909)
  return (h^h>>>16)>>>0
}
// Smooth lattice noise from 0 to 1.
export function noise(seed,x,y) {
  const i=Math.floor(x),j=Math.floor(y)
  let u=x-i,v=y-j
  u*=u*(3-2*u);v*=v*(3-2*v)
  const a=hash(seed,i,j),b=hash(seed,i+1,j),c=hash(seed,i,j+1),d=hash(seed,i+1,j+1)
  return (a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v)/4294967296
}
function shuffle(list,rng) {
  for(let i=list.length-1;i>0;i--) {
    const j=Math.floor(rng()*(i+1))
    ;[list[i],list[j]]=[list[j],list[i]]
  }
  return list
}

// Reef walls follow a contour of slow noise. Dividing by the slope keeps
// them equally thick everywhere. A second field cuts wide passages.
const walls=[2.7,1.9,1.3,3.5,3.1]
const sunshine=[.55,.34,.3,.1,.05]

export class Atlas {
  constructor(seed,radius=RADIUS) {
    this.seed=seed>>>0
    this.radius=radius
    this.half=radius/CHUNK
    this.span=2*this.half
    this.chunks=new Map()
    const rng=stream(hash(seed,17,4))
    const sites=[{x:0,y:0,biome:0}]
    // Smaller maps have smaller waters, but never too few of them.
    const gap=Math.max(72,176*radius/RADIUS),rows=Math.ceil(radius/gap)
    for(let j=-rows;j<=rows;j++) for(let i=-rows;i<=rows;i++) {
      if(!i && !j) continue
      const x=(i+(j&1 ? .5 : 0)+(rng()-.5)*.6)*gap,y=(j+(rng()-.5)*.6)*gap*.9
      if(Math.hypot(x,y)<radius+20 && Math.hypot(x,y)>gap*.55) sites.push({x,y,d:Math.hypot(x,y)})
    }
    // Kelp and open currents surround the home lagoon. Hot vents and the
    // deep are always a real journey away.
    const home=[],far=[]
    for(const s of sites.slice(1).sort((a,b)=>a.d-b.d)) {
      const deck=s.d<250*radius/RADIUS ? home : far
      if(!deck.length) deck.push(...shuffle(deck===home ? [1,2,1,2,0] : [0,1,2,3,4,3,4],rng))
      s.biome=deck.pop()
    }
    this.sites=sites
  }
  // The two closest waters and the distance to the border between them.
  water(x,y) {
    const a=x+34*(noise(this.seed^91,x/46,y/46)-.5),b=y+34*(noise(this.seed^37,x/46,y/46)-.5)
    let first=Infinity,second=Infinity,one=0,two=0
    for(const s of this.sites) {
      const d=(s.x-a)**2+(s.y-b)**2
      if(d<first) {
        if(s.biome!==one) {second=first;two=one}
        first=d;one=s.biome
      } else if(d<second && s.biome!==one) {second=d;two=s.biome}
    }
    return {biome:one,other:two,edge:(Math.sqrt(second)-Math.sqrt(first))/2}
  }
  biome(x,y) {return this.water(x,y).biome}
  danger(x,y) {
    const b=this.biome(x,y)
    return Math.min(1,Math.hypot(x,y)/this.radius*.92+(b===4 ? .16 : b===3 ? .09 : 0))
  }
  // Open water keeps one heading for a long way, so it works as a road.
  flow(x,y) {
    const {biome,edge}=this.water(x,y)
    if(biome!==2) return null
    const a=2.2*TAU*noise(this.seed^211,x/190,y/190)
    const force=1.9*Math.min(1,edge/8)
    return {x:force*Math.cos(a),y:force*Math.sin(a)}
  }
  rocks(cx,cy) {
    const chunk=this.chunk(cx,cy)
    if(chunk.rocks) return chunk.rocks
    const rng=stream(hash(this.seed^5,cx,cy)),rocks=chunk.rocks=[]
    for(let j=0;j<4;j++) for(let i=0;i<4;i++) {
      const x=cx*CHUNK+4*i+2+(rng()-.5)*2.6,y=cy*CHUNK+4*j+2+(rng()-.5)*2.6
      const size=rng(),lone=rng()
      const d=Math.hypot(x,y)
      if(d<START || d>this.radius+2) continue
      const height=(a,b)=>noise(this.seed^77,a/58,b/58)
      const h=height(x,y),slope=Math.hypot(height(x+1,y)-h,height(x,y+1)-h)
      const depth=walls[chunk.biome]-Math.abs(h-.5)/Math.max(.004,slope)
      const open=noise(this.seed^133,x/31,y/31)<.47
      if(depth>0 && !open) rocks.push({x,y,r:1.7+1.1*size+.13*depth})
      else if(lone<.014) rocks.push({x,y,r:.9+1.5*size})
    }
    return rocks
  }
  pools(cx,cy) {
    const chunk=this.chunk(cx,cy)
    if(chunk.pools) return chunk.pools
    const rng=stream(hash(this.seed^23,cx,cy)),pools=chunk.pools=[]
    if(!cx && cy===-1) pools.push({x:7,y:-3,r:3})
    else if(rng()<sunshine[chunk.biome]) {
      const r=2.6+1.9*rng()
      const x=(cx+rng())*CHUNK,y=(cy+rng())*CHUNK
      if(Math.hypot(x,y)<this.radius-r && Math.hypot(x,y)>9 && !this.solid(x,y,r-.7)) pools.push({x,y,r})
    }
    return pools
  }
  chunk(cx,cy) {
    const key=(cy+512)*1024+cx+512
    let chunk=this.chunks.get(key)
    if(!chunk) {
      chunk={cx,cy,biome:this.biome((cx+.5)*CHUNK,(cy+.5)*CHUNK)}
      this.chunks.set(key,chunk)
    }
    return chunk
  }
  // Every rock that can reach a rectangle, including the ones centred next door.
  around(left,top,right,bottom) {
    const found=[]
    for(let y=Math.floor((top-4)/CHUNK);y<=Math.floor((bottom+4)/CHUNK);y++)
      for(let x=Math.floor((left-4)/CHUNK);x<=Math.floor((right+4)/CHUNK);x++)
        for(const r of this.rocks(x,y))
          if(r.x+r.r>left && r.x-r.r<right && r.y+r.r>top && r.y-r.r<bottom) found.push(r)
    return found
  }
  solid(x,y,margin=0) {
    return Math.hypot(x,y)>this.radius-margin ||
      this.around(x-margin,y-margin,x+margin,y+margin).some(r=>Math.hypot(r.x-x,r.y-y)<r.r+margin)
  }
}
