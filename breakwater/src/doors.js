import { M } from './materials.js'
import { SCALE } from './world.js'
import { RADIUS } from './player.js'

const clamp = (x,a,b) => Math.max(a,Math.min(x,b))
const clearance=RADIUS*SCALE+.5
const colours = {glass:M.Steel,shop:M.Teal,steel:M.Roof,wood:M.Wood,barn:M.Red,gate:M.Steel}

// Both sides of the leaf share the same glazing, lock, hinges and cutouts.
// The coordinates below stay on the leaf, even when it turns or rolls up.
function finish({style,w,h,paint=colours[style],pair},x,y) {
  if (style==='gate') {
    const inset=Math.min(x,w-1-x)
    if (!y) return M.Rubber
    if (y===1) return ((x>>1)&1)?M.Yellow:M.Black
    if (!inset) return M.Iron
    const count=Math.floor((w-3)/8), start=Math.round((w-count*8+1)/2)
    const light=y-Math.min(h-6,11), pane=(x-start)%8
    if (x>=start && x<start+count*8 && light>=0 && light<5 && pane<7)
      return !light || light===4 || !pane || pane===6 ? M.Iron : M.Glass
    if (y===5 && Math.abs(x-w/2)<3) return M.Tin
    if (y%6===0) return paint===M.Steel?M.Roof:M.Steel
    if (inset===1 && y%6===1) return M.Tin
    return paint
  }
  const split=Math.ceil(w/2), right=pair && x>=split
  const width=pair ? (right?w-split:split) : w
  const u=right?w-1-x:x, edge=width-1-u
  const lock=style==='wood' ? M.Yellow : M.Tin
  if (style==='barn') {
    if (edge===1 && y>=7 && y<=10) return M.Iron
    if ((y===3 || y===h-4) && u<width*.44) return u===1 ? M.Tin : M.Iron
    if (edge && (y===2 || y===h-3 || Math.abs(u-(width-1)*(y-3)/(h-7))<.75)) return M.Timber
    if (u%5===1 && edge>1) return paint===M.Wood?M.Plank:M.RedDark
    return paint
  }
  if (edge===1 && y>=7 && y<=10) return y===7?M.Iron:lock
  if (edge===2 && y===9) return lock
  if (!u && (y===3 || y===h-4)) return M.Iron
  if (style==='steel') {
    if (u>=2 && edge>=2 && y>=h-7 && y<h-2) return y===h-7 || y===h-3 ? M.Iron:M.Glass
    if (u>=2 && edge>=2 && (y===3 || y===5)) return M.Iron
    return y===0?M.Steel:paint
  }
  if (style==='wood') {
    if (u<2 || edge<2 || y<2 || y>=h-2 || y===8 || y===9) return paint
    if (width>=10 && u===(width>>1)) return paint
    return u===2 || y===7 || y===h-3 ? M.Timber : paint===M.Wood?M.Plank:M.Wood
  }
  if (y===0) return M.Iron
  if (y===1) return M.Tin
  if (!u || !edge || y===h-1 || y===8) return paint
  if (style==='shop' && (y<5 || y===h-5 || (y>h-5 && u===(width>>1)))) return paint
  return M.Glass
}

// Map a closed column to one or more live columns. A rotating diagonal is
// rasterised as a connected staircase so a thin door never leaks rays.
function columns(d,step) {
  const out=[]
  if (d.swing && step) {
    const theta=Math.PI*.5*step/d.travel, r=d.w-1
    const dx=Math.round(Math.cos(theta)*r), dz=Math.round(Math.sin(theta)*r)
    for (let i=0;i<=dx+dz;i++) {
      const along=Math.round(i*dx/(dx+dz))
      const src=Math.round(i*r/(dx+dz))
      out.push([d.right?r-src:src,d.right?r-along:along,d.swing*(i-along)])
    }
  } else {
    for(let i=0;i<d.w;i++) {
      const right=d.pair && i>=Math.ceil(d.w/2)
      const u=d.gate ? i : i+(right?Math.min(step,Math.floor(d.w/2)-1):-step)
      if (u>=0 && u<d.w) out.push([i,u,0])
    }
  }
  return out
}

function positions(world,d,step) {
  const cells=new Map(), rise=d.gate?step:0
  for (const [src,u,v] of columns(d,step)) {
    const x=d.x+u*d.c+v*d.s, z=d.z-u*d.s+v*d.c
    let i=world.index(x,d.y+rise,z)
    for(let j=0;j<d.h-rise;j++,i+=world.plane) {
      const k=src+j*d.w
      if(d.material[k]) cells.set(i,k)
    }
  }
  return cells
}

function coordinates(world,i) {
  return [i%world.width,Math.floor(i/world.plane),Math.floor(i/world.width)%world.depth]
}

// The hinge opens away from the visitor. Tight landings and small shops
// with furniture in the sweep use a pocket instead of clipping the wall.
function selectMotion(world,d,side) {
  d.swing=0
  d.travel=d.gate?d.h-1:Math.ceil(d.w/(d.pair?2:1))-1
  if(d.gate || d.pair || d.style==='glass' || d.style==='barn') return
  d.swing=side>0?-1:1
  for(const right of [false,true]) {
    d.right=right
    let clear=true
    for(let k=1;clear && k<=d.travel;k++) {
      for(const [,u,v] of columns(d,k)) {
        if(!v) continue
        const x=d.x+u*d.c+v*d.s, z=d.z-u*d.s+v*d.c
        for(let y=d.y;y<d.y+d.h;y++) if(!world.inside(x,y,z) || world.get(x,y,z)) {
          clear=false
          break
        }
        if(!clear) break
      }
    }
    if(clear) return
  }
  d.swing=0
}

function local(d,eye) {
  const x=eye[0]*SCALE-d.x-.5, z=eye[2]*SCALE-d.z-.5
  return [x*d.c-z*d.s,eye[1]*SCALE-d.y-.5,x*d.s+z*d.c]
}

function chime(game,d,stop) {
  if(game.replaying) return
  const [u,y,v]=local(d,game.player.eye)
  const distance=Math.hypot(u-clamp(u,0,d.w-1),y-clamp(y,0,d.h),v)/SCALE
  if(distance>15) return
  const gain=.8/(1+.08*distance*distance)
  const play=(type,hz,end,len,vol,delay=0)=>game.sound.voice?.(type,hz,end,len,gain*vol,delay)
  if(stop) {
    play('noise',d.gate?380:530,95,.16,.4)
    play('triangle',d.gate?99:146,54,.13,.14)
    play('noise',2200,880,.067,.2,.04)
  } else if(d.gate) {
    play('triangle',83,122,d.duration,.12)
    for(let t=0;t<d.duration-.05;t+=.1) play('noise',780,310,.18,.18,t)
  } else {
    play('noise',2850,620,.084,.34)
    if(d.swing) play('triangle',610,342,.28,.036,.045)
    else play('noise',510,170,.43,.21,.045)
  }
}

export class Doors {
  moving=new Set()
  constructor(world) {
    this.world=world
    this.items=(world.doors??[]).map(spec=>{
      const d={...spec,gate:spec.style==='gate',pair:spec.w>=14}
      const name=d.gate?'roller gate':d.style==='barn'?'barn doors':d.pair?'double doors':'door'
      d.label='Open '+name
      d.other='Close '+name
      d.duration=d.gate?clamp(d.h/25,.85,2):d.style==='barn'?.86:.44
      d.original=new Uint8Array(d.w*d.h)
      for(let j=0;j<d.h;j++) for(let i=0;i<d.w;i++) {
        const x=d.x+i*d.c, z=d.z-i*d.s
        if(world.get(x,d.y+j,z)) continue
        const id=finish(d,i,j)
        d.original[i+j*d.w]=id
        world.set(x,d.y+j,z,id)
      }
      return d
    })
    this.reset()
  }

  reset() {
    this.moving.clear()
    for(const d of this.items) {
      d.material=d.original.slice()
      d.returning=d.active=false
      d.swing=d.step=d.time=0
      d.cells=positions(this.world,d,0)
    }
  }

  // Check visibility against the real wall. An open door can also be
  // operated by looking through the aperture from the opposite room.
  nearby({eye,dir},requireAim=false) {
    let result=null, best=Infinity
    const w=this.world
    for(const d of this.items) {
      if(this.moving.has(d)) continue
      const [u,y,v]=local(d,eye)
      if(Math.abs(v)>18 || u< -18 || u>d.w+17 || y< -8 || y>d.h+7) continue
      if(requireAim) {
        if(!dir) continue
        const depth=dir[0]*d.s+dir[2]*d.c
        if(depth*v>=0) continue
        const t=-v/depth
        const across=u+t*(dir[0]*d.c-dir[2]*d.s), height=y+t*dir[1]
        if(across<-.5 || across>d.w-.5 || height<-.5 || height>d.h-.5) continue
      }
      const a=clamp(u,0,d.w-1)-u, b=clamp(y,1,d.h-2)-y
      const ray=[(a*d.c-v*d.s)/SCALE,b/SCALE,(-a*d.s-v*d.c)/SCALE]
      const dist=Math.hypot(...ray)
      if(dist>2.25) continue
      const facing=dir && dist>.01 ? (ray[0]*dir[0]+ray[2]*dir[2])/dist : 1
      const score=dist-facing*.55
      if(score>=best || facing<-.38) continue
      const hit=w.ray(eye,ray,dist-.09)
      if(hit) {
        const cell=hit.point.map((p,i)=>Math.floor(p*SCALE-hit.normal[i]*.05))
        if(!d.cells.has(w.index(...cell))) continue
      }
      for(const [i,k] of d.cells) if(w.data[i] && (w.data[i]===d.material[k] || w.data[i]===M.Black)) {
        best=score
        result=d
        break
      }
    }
    return result
  }

  use(game,d,eye,isLocal=true) {
    if(!d || this.moving.has(d)) return false
    const [u,,v]=local(d,eye)
    if(d.active && Math.abs(v)<clearance && u> -clearance && u<d.w-1+clearance) {
      if(!game.replaying && isLocal) game.notify('Stand clear of the doorway')
      return false
    }
    if(!d.step) selectMotion(this.world,d,v)
    d.active=!d.active
    this.moving.add(d)
    chime(game,d,false)
    return true
  }

  move(game,d,step) {
    const w=this.world
    // Read back damage before removing anything. Missing panes stay missing
    // in the pocket and on the next close. Charred cells keep their colour.
    // At a diagonal, two adjacent voxels may represent the same board.
    // Check both against the old finish before marking the board as lost.
    const missing=[]
    for(const [i,k] of d.cells) {
      const id=w.data[i]
      if(id===d.material[k]) continue
      if(id===M.Black) d.material[k]=id
      else {
        missing.push(k)
        d.cells.delete(i)
      }
    }
    for(const k of missing) d.material[k]=0
    const next=positions(w,d,step)
    const p=!(game.coop && game.replaying) && !game.driving && game.player
    let separate=false
    for(const [i] of next) {
      if(d.cells.has(i)) continue
      const [x,y,z]=coordinates(w,i)
      if(w.solid(x,y,z)) return false
      if(w.reserved?.(x,y,z)) return false
      if(p && Math.abs(p.x*SCALE-x-.5)<clearance && Math.abs(p.z*SCALE-z-.5)<clearance &&
        p.y*SCALE<y+1 && (p.y+p.height)*SCALE>y) {
        if(!game.coop) return false
        separate=true
      }
    }
    for(const [i] of d.cells) if(!next.has(i)) w.set(...coordinates(w,i),0)
    for(const [i,k] of next) if(w.data[i]!==d.material[k]) w.set(...coordinates(w,i),d.material[k])
    d.cells=next
    d.step=step
    if(separate) p.separateFromDoor(w)
    return true
  }

  step(game,dt) {
    for(const d of this.moving) {
      d.time=clamp(d.time+(d.active?dt:-dt)/d.duration,0,1)
      const goal=Math.round(d.travel*(.5-.5*Math.cos(Math.PI*d.time)))
      if(goal!==d.step && !this.move(game,d,goal)) {
        // A vehicle, debris or a person caught in the opening stops it.
        // Back out on the first obstruction, never overwrite a blocking cell.
        if(!d.returning) {
          d.returning=true
          d.active=!d.active
          continue
        }
        d.active=d.step>0
      } else if(d.time>0 && d.time<1) continue
      this.moving.delete(d)
      d.returning=false
      this.world.adopt(d.cells.keys())
      chime(game,d,true)
    }
  }
}
