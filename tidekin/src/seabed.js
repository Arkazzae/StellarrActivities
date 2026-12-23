import { CHUNK,hash,noise } from './atlas.js'
import { Pixels } from './pixels.js'
import { palette } from './pigment.js'
import { stream } from './species.js'
import { TAU } from './body.js'

// The ocean floor is painted one chunk at a time, close to the pixel size
// of the swimmers above it. Neighbouring chunks agree on every edge because
// all shapes come from world coordinates.
const DENSITY=12
const SIZE=CHUNK*DENSITY
const EDGE=9
const WIDE=SIZE+2*EDGE
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(n=>(n+.5)/16)

const ground=['0d4767 105676 146583 1c7590','0a444d 0e5557 13675f 1d7a69','0c3561 104274 155086 1f6098',
  '241c3b 322542 432e49 573a4e','090d2a 0d1334 121b41 192551'].map(palette)
const specks=['8fe8d5 0b3a58','9be3a4 08363f','a9d4ee 0a2c54','e59a68 1b142d','7f8fe0 060920'].map(palette)
const stone=['0a2138 1d4460 2e6377 4a8790 82bda9 c4e8c0','07231f 15463f 246355 3f846a 79b27d c3dc96',
  '0a1b3a 1f3b66 33578a 5079a9 86a9cb c4dcea','150d20 33203a 523048 7b4650 ae6b57 e7a06b','050817 141b3d 232e5c 384682 5b6cb2 94a5e2'].map(palette)
const growths=['ef7f8c ffc78f 6fd6b5','b7d65f 6fbf6a e9d27a','8fd0e8 b9a6ee e4f4ff','ff8a3c ffc85a 9c3b3a','67e0e8 b48bff 4d6be0'].map(palette)
const shadow=palette('071d33 052a2e 08214a 120b1e 04071a')
const weed={
  grass:palette('0a3b50 1a7a78 43b498'),coral:palette('5f2f56 d35f7d ffb08a'),violet:palette('3d2c66 8c62b8 dba2ea'),
  kelp:palette('063a35 1c7a55 78c063'),olive:palette('183a24 5c8a3a bcd062'),reed:palette('0b2e58 2f73a0 8fcbe0'),
  tube:palette('5a2338 d9693f ffd06a'),ash:palette('1c1329 6b3d4d c98462'),glow:palette('10204e 3aa6cf b4fbff'),bloom:palette('231450 8a55d6 e2b4ff'),
}
const flora=[
  [['tuft','grass',5],['tuft','coral',2],['tuft','violet',1],['pebbles','grass',2],['tubes','tube',1]],
  [['frond','kelp',6],['frond','olive',3],['tuft','kelp',4],['pebbles','kelp',1]],
  [['tuft','reed',3],['pebbles','reed',4],['frond','reed',1]],
  [['chimney','tube',2],['pebbles','ash',4],['tuft','ash',2],['tubes','tube',2]],
  [['polyps','glow',4],['polyps','bloom',3],['tuft','violet',1],['pebbles','bloom',2]],
]
const amount=[7,13,6,8,8]
const REACH=4.6

function decorate(atlas,cx,cy) {
  const chunk=atlas.chunk(cx,cy)
  if(chunk.decor) return chunk.decor
  const rng=stream(hash(atlas.seed^401,cx,cy)),list=chunk.decor=[]
  for(let n=Math.round(amount[chunk.biome]*(.6+.8*rng()));n>0;n--) {
    const x=(cx+rng())*CHUNK,y=(cy+rng())*CHUNK
    const biome=atlas.biome(x,y),deck=flora[biome]
    let roll=rng()*deck.reduce((s,d)=>s+d[2],0),pick=deck[0]
    for(const d of deck) if((roll-=d[2])<0) {pick=d;break}
    const size=.6+.8*rng(),seed=Math.floor(rng()*1e9)
    if(!atlas.solid(x,y,.35)) list.push({x,y,size,seed,kind:pick[0],colors:weed[pick[1]],shade:shadow[biome]})
  }
  return list.sort((a,b)=>a.y-b.y)
}

const paint={
  // Short blades fanning out of a single root.
  tuft(p,x,y,s,rng,c,shade) {
    p.ellipse(x,y+2,s*8,s*3,shade)
    const n=4+Math.floor(3*rng())
    for(let k=0;k<n;k++) {
      const lean=(k-(n-1)/2)/n*2.1+(rng()-.5)*.3,len=s*(9+7*rng()),wave=rng()*TAU
      for(let j=0;j<len;j++) {
        const t=j/len,u=x+lean*j*.7+1.4*Math.sin(wave+t*4)*t,v=y-j
        const w=t<.7 ? 2 : 1
        p.box(u,v,w,1,c[t<.35 ? 0 : t<.8 ? 1 : 2])
      }
      if(c===weed.coral || c===weed.violet) p.disk(x+lean*len*.7+.5,y-len,1.6,c[2])
    }
  },
  // Broad leaves lying in the water, seen from above.
  frond(p,x,y,s,rng,c,shade) {
    const n=3+Math.floor(4*rng()),turn=rng()*TAU
    const leaves=Array.from({length:n},(_,k)=>({a:turn+k*TAU/n+(rng()-.5)*.6,len:s*(20+18*rng()),bend:(rng()-.5)*2.2}))
    for(const pass of [0,1,2]) for(const {a,len,bend} of leaves) {
      let u=x,v=y
      for(let j=0;j<len;j++) {
        const t=j/len,b=a+bend*t+.35*Math.sin(t*9+turn)
        u+=Math.cos(b);v+=Math.sin(b)
        const w=(.7+2.9*Math.sin(Math.PI*Math.min(1,.12+t*.9))**.7)*(.7+.35*s)
        if(pass===0) p.disk(u+2.5,v+4,w+.4,shade)
        else if(pass===1) p.disk(u,v,w+.9,c[0])
        else {
          p.disk(u,v,w,c[1])
          p.disk(u-w*.25,v-w*.35,w*.35,c[2])
        }
      }
    }
    p.disk(x,y,2.6*s,c[0]);p.disk(x-.5,y-.7,1.6*s,c[2])
  },
  pebbles(p,x,y,s,rng,c,shade) {
    for(let k=0;k<4;k++) {
      const u=x+(rng()-.5)*22*s,v=y+(rng()-.5)*15*s,r=1+2.1*rng()*s
      p.disk(u+.8,v+1.4,r+.3,shade);p.disk(u,v,r,c[1]);p.disk(u-r*.25,v-r*.35,r*.45,c[2])
    }
  },
  tubes(p,x,y,s,rng,c,shade) {
    p.ellipse(x,y+2,s*9,s*4,shade)
    const n=4+Math.floor(3*rng())
    for(let k=0;k<n;k++) {
      const u=x+(k-n/2)*4.4*s,h=(6+9*rng())*s,v=y+(rng()-.5)*4
      p.box(u,v-h,4,h+1,c[0]);p.box(u+1,v-h,2,h,c[1])
      p.box(u-1,v-h-1,6,3,c[1]);p.box(u,v-h-1,4,1,c[2]);p.box(u+1,v-h,2,1,c[0])
    }
  },
  chimney(p,x,y,s,rng,c,shade) {
    const r=8*s
    p.disk(x+2,y+3,r+3,shade)
    for(let k=0;k<9;k++) {
      const a=k*TAU/9+rng()*.4
      p.disk(x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.75,r*(.34+.14*rng()),k%2 ? stone[3][1] : stone[3][2])
    }
    p.disk(x,y,r*.74,stone[3][0]);p.disk(x,y,r*.5,c[0]);p.disk(x,y,r*.36,c[1]);p.disk(x-.5,y-.5,r*.18,c[2])
  },
  polyps(p,x,y,s,rng,c) {
    for(let k=0;k<5;k++) {
      const u=x+(rng()-.5)*20*s,v=y+(rng()-.5)*14*s,r=1+1.5*rng()*s
      p.halo(u,v,r*4.4,c[0])
      p.disk(u,v,r+.5,c[1]);p.disk(u-.4,v-.5,r*.6,c[2])
    }
  },
}

class Floor extends Pixels {
  box(x,y,w,h,c) {
    const x0=Math.max(0,Math.round(x)),y0=Math.max(0,Math.round(y))
    const x1=Math.min(this.w,Math.round(x)+Math.max(1,Math.round(w))),y1=Math.min(this.h,Math.round(y)+Math.max(1,Math.round(h)))
    for(let j=y0;j<y1;j++) if(x0<x1) this.data.fill(c,j*this.w+x0,j*this.w+x1)
  }
  ellipse(x,y,a,b,c) {
    for(let j=Math.max(0,Math.ceil(y-b));j<=Math.min(this.h-1,y+b);j++) {
      const r=a*Math.sqrt(Math.max(0,1-((j-y)/b)**2))
      this.box(x-r,j,2*r,1,c)
    }
  }
  // Dithered light fades out without translucent pixels.
  halo(x,y,r,c) {
    for(let j=Math.max(0,Math.ceil(y-r));j<=Math.min(this.h-1,y+r);j++)
      for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(this.w-1,x+r);i++) {
        const d=Math.hypot(i-x,j-y)/r
        if(1-d>bayer[(j&3)*4+(i&3)]*1.15) this.data[j*this.w+i]=c
      }
  }
}

const field=new Float32Array(WIDE*WIDE)
function relief(atlas,left,top) {
  const pad=EDGE/DENSITY
  const rocks=atlas.around(left-pad,top-pad,left+CHUNK+pad,top+CHUNK+pad)
  const far=Math.hypot(Math.max(Math.abs(left),Math.abs(left+CHUNK)),Math.max(Math.abs(top),Math.abs(top+CHUNK)))
  const shore=far+pad>atlas.radius-1
  if(!rocks.length && !shore) return false
  field.fill(9)
  const k=1.15
  const join=(n,d)=>{
    const f=field[n],t=Math.max(0,Math.min(1,.5+.5*(f-d)/k))
    field[n]=f+t*(d-f)-k*t*(1-t)
  }
  for(const r of rocks) {
    const span=r.r+1.6
    const x0=Math.max(0,Math.floor((r.x-span-left)*DENSITY)+EDGE),x1=Math.min(WIDE-1,Math.ceil((r.x+span-left)*DENSITY)+EDGE)
    const y0=Math.max(0,Math.floor((r.y-span-top)*DENSITY)+EDGE),y1=Math.min(WIDE-1,Math.ceil((r.y+span-top)*DENSITY)+EDGE)
    for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++)
      join(j*WIDE+i,Math.hypot((i-EDGE+.5)/DENSITY+left-r.x,(j-EDGE+.5)/DENSITY+top-r.y)-r.r)
  }
  if(shore) for(let j=0;j<WIDE;j++) for(let i=0;i<WIDE;i++) {
    const x=(i-EDGE+.5)/DENSITY+left,y=(j-EDGE+.5)/DENSITY+top
    join(j*WIDE+i,atlas.radius-Math.hypot(x,y)+1.9*noise(atlas.seed^660,x/3.7,y/3.7))
  }
  return true
}

export function paintChunk(p,atlas,cx,cy) {
  const seed=atlas.seed,left=cx*CHUNK,top=cy*CHUNK,{data}=p
  // Water type and slow colour changes on a coarse grid of 4 px.
  const G=SIZE/4+1,tone=new Float32Array(G*G),kind=new Uint8Array(G*G),next=new Uint8Array(G*G),blend=new Float32Array(G*G)
  for(let j=0;j<G;j++) for(let i=0;i<G;i++) {
    const x=left+i*4/DENSITY,y=top+j*4/DENSITY,n=j*G+i
    const {biome,other,edge}=atlas.water(x,y)
    kind[n]=biome;next[n]=other
    blend[n]=edge<4 ? .5*(1-edge/4) : 0
    tone[n]=.55*noise(seed^601,x/27,y/27)+.3*noise(seed^602,x/8,y/8)+.15*noise(seed^603,x/2.6,y/2.6)
  }
  for(let j=0;j<SIZE;j++) for(let i=0;i<SIZE;i++) {
    const a=i>>2,b=j>>2,u=(i&3)/4,v=(j&3)/4,n=b*G+a
    const t=(tone[n]*(1-u)+tone[n+1]*u)*(1-v)+(tone[n+G]*(1-u)+tone[n+G+1]*u)*v
    const d=bayer[(j&3)*4+(i&3)]
    const mix=(blend[n]*(1-u)+blend[n+1]*u)*(1-v)+(blend[n+G]*(1-u)+blend[n+G+1]*u)*v
    const water=mix>d ? next[n] : kind[n]
    const x=left+i/DENSITY,y=top+j/DENSITY
    const ripple=water===2 ? .16*Math.sin(x*1.5+y*2.4+7*t) : water===0 ? .07*Math.sin(x*2.2-y*1.3+9*t) : 0
    let c=ground[water][Math.max(0,Math.min(3,Math.floor((t-.26+ripple)*7.4+(d-.5)*.55)))]
    const grain=hash(seed^71,Math.floor(x*DENSITY+.5),Math.floor(y*DENSITY+.5))
    if(grain<5200000) c=specks[water][grain&1]
    if(water===3) {
      const crack=Math.abs(noise(seed^88,x/6.5,y/6.5)-.5)+.6*Math.max(0,.45-noise(seed^89,x/21,y/21))
      if(crack<.0075) c=growths[3][1]
      else if(crack<.016) c=growths[3][0]
      else if(crack<.034) c=growths[3][2]
    }
    data[j*SIZE+i]=c
  }
  for(let b=-1;b<=1;b++) for(let a=-1;a<=1;a++) for(const o of decorate(atlas,cx+a,cy+b)) {
    if(o.x<left-REACH || o.x>left+CHUNK+REACH || o.y<top-REACH || o.y>top+CHUNK+REACH) continue
    paint[o.kind](p,(o.x-left)*DENSITY,(o.y-top)*DENSITY,o.size,stream(o.seed),o.colors,o.shade)
  }
  if(!relief(atlas,left,top)) return
  for(let j=0;j<SIZE;j++) for(let i=0;i<SIZE;i++) {
    const n=(j+EDGE)*WIDE+i+EDGE,f=field[n],g=((j>>2)*G)+(i>>2)
    const water=blend[g]>bayer[(j&3)*4+(i&3)] ? next[g] : kind[g]
    if(f>0) {
      if(field[n-EDGE*WIDE+WIDE-6]<0 || field[n-5*WIDE-3]<0) data[j*SIZE+i]=shadow[water]
      continue
    }
    const c=stone[water],x=left+i/DENSITY,y=top+j/DENSITY
    const dx=field[n+2]-field[n-2],dy=field[n+2*WIDE]-field[n-2*WIDE],len=Math.hypot(dx,dy)||1
    const light=-(dx*.55+dy*.84)/len
    const rough=noise(seed^640,x*1.25,y*1.25),fine=noise(seed^641,x*3.4,y*3.4)
    const d=bayer[(j&3)*4+(i&3)]-.5
    let level
    if(f>-.13) level=0
    else if(f>-.95-.35*rough) level=2.2+light*1.75+(fine-.5)*.8
    // The rim of the ocean falls away into the dark.
    else level=2.05+(rough-.5)*2.3+(fine-.5)*.8+d*.35-Math.max(0,Math.min(2.4,(-f-3.4)*.42))
    // Soft growth covers the lit shoulders of a wall.
    if(f<-.3 && f>-1.7 && light>-.2 && noise(seed^650,x/1.9,y/1.9)>.66 && fine>.4)
      data[j*SIZE+i]=growths[water][fine>.62 ? 1 : 0]
    else data[j*SIZE+i]=c[Math.max(0,Math.min(5,Math.round(level)))]
  }
}

// The same water from far away: a tile covers 4 or 16 chunks across. Rocks
// become outlines, growth becomes specks and sunlight is part of the floor.
const abyss=palette('071e35')[0],sunny=palette('d9c874 f4eaa0')
function paintFar(p,atlas,level,tx,ty) {
  const side=CHUNK*4**level,unit=side/SIZE,left=tx*side,top=ty*side,{data}=p
  const seed=atlas.seed,G=SIZE/4+1,tone=new Float32Array(G*G),kind=new Uint8Array(G*G)
  for(let j=0;j<G;j++) for(let i=0;i<G;i++) {
    const x=left+i*4*unit,y=top+j*4*unit,n=j*G+i
    kind[n]=atlas.biome(x,y)
    tone[n]=.62*noise(seed^601,x/27,y/27)+.38*noise(seed^602,x/8,y/8)
  }
  for(let j=0;j<SIZE;j++) for(let i=0;i<SIZE;i++) {
    // Dither between neighbouring samples instead of blending them.
    const d=bayer[(j&3)*4+(i&3)],n=((j+4*d)>>2)*G+((i+4*bayer[(i&3)*4+(j&3)])>>2)
    data[j*SIZE+i]=ground[kind[n]][Math.max(0,Math.min(3,Math.floor((tone[n]-.26)*7.4+(d-.5)*.7)))]
  }
  const span=4**level,at=o=>[(o.x-left)/unit,(o.y-top)/unit]
  const chunks=[]
  for(let b=-1;b<=span;b++) for(let a=-1;a<=span;a++) chunks.push([tx*span+a,ty*span+b])
  if(level===1) for(const [a,b] of chunks) for(const o of decorate(atlas,a,b)) {
    const [x,y]=at(o)
    if(o.size>.8) p.disk(x,y,1.5*o.size,o.colors[0])
    p.box(x-1,y-1,2,1,o.colors[o.size>1 ? 2 : 1])
  }
  for(const [a,b] of chunks) for(const z of atlas.pools(a,b)) {
    const [x,y]=at(z)
    p.halo(x,y,z.r/unit*1.5,sunny[0])
    p.halo(x,y,z.r/unit,sunny[1])
  }
  const rocks=chunks.flatMap(([a,b])=>atlas.rocks(a,b)).map(r=>[...at(r),r.r/unit,stone[atlas.biome(r.x,r.y)]])
  for(const [x,y,r] of rocks) p.disk(x+.5/unit,y+.8/unit,r+.3/unit,stone[4][0])
  for(const [x,y,r,c] of rocks) p.disk(x,y,r,c[1])
  for(const [x,y,r,c] of rocks) p.disk(x-.12*r,y-.16*r,.8*r,c[2])
  for(const [x,y,r,c] of rocks) p.disk(x-.26*r,y-.34*r,.42*r,c[level===1 ? 4 : 3])
  if(Math.hypot(Math.max(Math.abs(left),Math.abs(left+side)),Math.max(Math.abs(top),Math.abs(top+side)))<atlas.radius) return
  for(let j=0;j<SIZE;j++) for(let i=0;i<SIZE;i++) {
    const depth=Math.hypot(left+(i+.5)*unit,top+(j+.5)*unit)-atlas.radius
    if(depth>0) data[j*SIZE+i]=depth<Math.max(1.5,2*unit) ? stone[4][3] : abyss
  }
}

// A set of textures follows the camera. Slots that scrolled away are painted
// over, so a long journey never allocates more memory.
export class Seabed {
  constructor(stage) {
    this.stage=stage
    this.slots=[]
    this.found=new Map()
  }
  clear() {
    this.slots=[];this.found.clear();this.atlas=null
  }
  visit(atlas) {
    if(this.atlas===atlas) return
    this.found.clear()
    for(const s of this.slots) s.used=-1
    this.atlas=atlas
  }
  slot(level,x,y,limit=56) {
    const key=level+','+x+','+y
    let s=this.found.get(key)
    if(!s) {
      const old=this.slots.length<limit ? null : this.slots.reduce((a,b)=>a.used<b.used ? a : b)
      if(old) {this.found.delete(old.key);s=old}
      else {
        s={t:this.stage.texture('floor'+this.slots.length,SIZE,SIZE)}
        s.p=new Floor(s.t.ctx,SIZE,SIZE)
        this.slots.push(s)
      }
      s.key=key
      this.found.set(key,s)
      if(level) paintFar(s.p,this.atlas,level,x,y)
      else paintChunk(s.p,this.atlas,x,y)
      if(this.stage.gpu) this.stage.gpu.writeTexture(s.t.texture,s.p.frame.data)
      else s.p.flush()
    }
    s.used=this.stage.frame
    return s
  }
  draw(atlas,x,y,w,h) {
    this.visit(atlas)
    const x0=Math.floor((x-w/2)/CHUNK),x1=Math.floor((x+w/2)/CHUNK)
    const y0=Math.floor((y-h/2)/CHUNK),y1=Math.floor((y+h/2)/CHUNK)
    for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) {
      const s=this.slot(0,i,j)
      this.stage.put(s.t,(i+.5)*CHUNK,(j+.5)*CHUNK,CHUNK*1.0015)
    }
    // Paint one more tile just outside the view, before it is needed.
    for(let j=y0-1;j<=y1+1;j++) for(let i=x0-1;i<=x1+1;i++) {
      const s=this.found.get('0,'+i+','+j)
      if(s) {s.used=this.stage.frame;continue}
      this.slot(0,i,j)
      return
    }
  }
  // A free camera can see the whole map. Pick the finest tiles that still
  // fit, and lay the coarser ones underneath while those are being painted.
  survey(atlas,x,y,w,h,budget=7) {
    this.visit(atlas)
    const start=performance.now(),area=level=>{
      const side=CHUNK*4**level,r=atlas.radius
      const clip=v=>Math.floor(Math.max(-r,Math.min(r-.01,v))/side)
      return {side,x0:clip(x-w/2),x1:clip(x+w/2),y0:clip(y-h/2),y1:clip(y+h/2)}
    }
    const tiles=a=>(a.x1-a.x0+1)*(a.y1-a.y0+1)
    let level=0
    while(level<2 && tiles(area(level))>150) level++
    const limit=tiles(area(level))+60
    let rest=false
    for(let k=2;k>=level;k--) {
      const {side,x0,x1,y0,y1}=area(k)
      for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) {
        const known=this.found.has(k+','+i+','+j)
        if(!known && performance.now()-start>budget) {rest=true;continue}
        // One coarse tile hides behind up to 256 fine ones: only the base
        // layer and the layer in view are worth painting.
        if(!known && k!==2 && k!==level) continue
        const s=this.slot(k,i,j,Math.max(56,limit))
        this.stage.put(s.t,(i+.5)*side,(j+.5)*side,side*1.0015)
      }
    }
    return !rest
  }
}
