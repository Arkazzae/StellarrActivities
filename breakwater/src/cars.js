import { M, steel } from './materials.js'

// Local +X is forward. Each axle position and each model cell is expressed
// in eighths of a metre, with the bottom face of the tyres on the ground.
export const axles = { hatch:[-10,10], pickup:[-13,12], van:[-13,13] }

function chassis(box,type,half,width,base) {
  const [rear,front]=axles[type]
  box(rear-3,base-1,-1,front-rear+7,1,3,M.Iron)
  for (const z of [-3,3]) box(1-half,base-1,z,2*half-1,2,1,M.Iron)
  for (const x of [rear,front]) {
    box(x,base-1,-width+1,1,1,2*width-1,M.Iron)
    box(x-1,base-1,-1,3,2,3,M.Iron)
  }
  box(1-half,base,-width+1,2*half-1,1,2*width-1,M.Iron)
  box(rear-3,base-1,4,front-rear+3,1,1,M.Steel)
  box(-half,base-1,4,half+rear,1,1,M.Tin)
  box(-half,base-1,4,1,1,1,M.Black)
}

// Cut wheel wells after painting the body. The axle spans the gap between
// the two inside faces so a dislodged wheel also takes its hub with it.
function wheels(box,type,width,r) {
  for (const x of axles[type]) for (const s of [-1,1]) {
    const z=s*width, inner=s>0?width-1:-width
    for (let y=0;y<=r*2+1;y++) {
      const dy=Math.abs(y-r)
      const arch=dy===r+1?r-1:dy===r?r:r+1
      box(x-arch,y,inner,arch*2+1,1,2,M.Air)
      if (y>r*2) continue
      const w=dy===r?r-1:r
      box(x-w,y,inner,w*2+1,1,2,M.Rubber)
      if (dy<r) {
        const rim=dy===0?r-1:dy===1&&r===3?1:0
        box(x-rim,y,z,rim*2+1,1,1,M.Tin)
      }
    }
    box(x,r,z,1,1,1,M.Iron)
    if (r===3) for (const dx of [-1,1]) for (const dy of [-1,1])
      box(x+dx,r+dy,z,1,1,1,M.Steel)
  }
}

function interior(box,x,y,seat) {
  // Seat backs, head rests, a central tunnel and a left-side driving position.
  box(x-4,y,0,9,1,1,M.Iron)
  box(x+2,y+1,0,1,2,1,M.Tin)
  box(x+2,y+3,0,1,1,1,M.Black)
  for (const z of [-3,3]) {
    box(x-2,y,z-1,5,1,3,M.Iron)
    box(x-2,y+1,z-2,5,1,5,seat)
    box(x-2,y+2,z-2,1,3,5,seat)
    box(x-2,y+5,z-1,1,1,3,M.Black)
  }
  box(x+5,y,-5,2,4,11,M.Roof)
  box(x+5,y+4,-4,2,1,3,M.Black)
  box(x+4,y+3,-3,1,1,1,M.Tin)
  box(x+3,y+3,-4,1,1,3,M.Black)
  box(x+3,y+4,-4,1,1,1,M.Black)
  box(x+3,y+4,-2,1,1,1,M.Black)
  box(x+3,y+5,-4,1,1,3,M.Black)
}

// The front glass follows the rake of the A pillars. Each successive
// row overlaps the glass below by a cell, including the shallow hatch.
function windscreen(box,x,y,width,offsets,id) {
  for (let i=0;i<offsets.length;i++) {
    const u=x-offsets[i], span=1+offsets[i]-(offsets[i-1]??0)
    box(u,y+i,1-width,span,1,2*width-1,M.Glass)
    for (const s of [-1,1]) {
      if (u>x-2) box(x-2,y+i,s*width,u-x+2,1,1,M.Glass)
      box(u,y+i,s*width,span,1,1,id)
    }
  }
  for (const s of [-1,1]) {
    box(x-2,y,s<0?-8:width,1,1,9-width,M.Black)
    box(x-3,y+1,s*8,2,1,1,id)
    box(x-3,y+1,s*8,1,1,1,M.Tin)
  }
}

function nose(box,length,y,width,id) {
  const x=length-1
  box(x-6,y-2,-4,6,3,9,M.Steel)
  box(x-4,y,-3,4,1,7,M.Iron)
  box(x,y-2,-width+1,1,4,2*width-1,id)
  box(x,y-1,-3,1,2,7,M.Black)
  for (const z of [-2,0,2]) box(x,y-1,z,1,1,1,M.Tin)
  for (const s of [-1,1]) {
    box(x,y-1,s<0?1-width:4,1,2,width-4,M.Lamp)
    box(x-1,y-1,s*width,1,1,1,M.Orange)
  }
  box(length,y-2,1-width,1,1,2*width-1,M.Iron)
  box(length,y-2,-2,1,1,5,M.White)
}

function hatch(box) {
  chassis(box,'hatch',16,6,2)
  box(-14,3,-5,6,4,11,M.TealDark)
  for (const s of [-1,1]) {
    const z=s*6
    box(-14,2,z,29,5,1,M.Teal)
    box(-14,2,z,29,1,1,M.TealDark)
    box(-13,5,z,27,1,1,M.TealLight)
    box(-12,7,z,20,4,1,M.Teal)
    box(-10,7,z,16,4,1,M.Glass)
    box(-3,7,z,1,4,1,M.Black)
    for (const x of [-9,-2]) box(x,6,z,2,1,1,M.Tin)
  }
  // Rear bench and parcel shelf behind the folding seat.
  box(-10,3,-5,6,2,11,M.Roof)
  box(-9,5,-5,1,3,11,M.Roof)
  box(-14,7,-5,6,1,11,M.TealDark)
  interior(box,0,3,M.Timber)
  windscreen(box,8,7,6,[0,1,2,4],M.Teal)
  for (let i=0;i<4;i++) {
    box(-15+i,7+i,-5,2,1,11,M.Glass)
    for (const s of [-1,1]) {
      box(-14+i,7+i,s*6,2,1,1,M.Teal)
      box(9-i,7+i,s*6,2,1,1,M.Air)
    }
  }
  box(-11,11,-5,17,1,11,M.Cream)
  box(-4,11,-3,6,1,7,M.Glass)
  box(-15,3,-5,1,4,11,M.Teal)
  box(-16,3,-5,1,1,11,M.Iron)
  box(-15,5,-2,1,1,5,M.White)
  box(-15,6,-1,1,1,3,M.Tin)
  box(-11,11,-1,1,1,3,M.Tail)
  for (const z of [-5,4]) {
    box(-15,4,z,1,2,2,M.Tail)
    box(-15,6,z,1,1,2,M.Orange)
  }
  nose(box,16,5,6,M.Teal)
  box(7,6,-5,8,1,11,M.Teal)
  wheels(box,'hatch',6,2)
}

function pickup(box) {
  chassis(box,'pickup',20,7,3)
  // Open load bed with a timber liner, steel tie bars and a recessed gate.
  for (let z=-6;z<=6;z++) box(-18,4,z,13,1,1,z%3?M.Wood:M.Timber)
  box(-19,3,-6,1,6,13,M.RedDark)
  box(-19,6,-5,1,2,11,M.Red)
  box(-19,7,-1,1,1,3,M.Iron)
  box(-20,3,-6,1,1,13,M.Tin)
  box(-20,3,-2,1,1,5,M.White)
  box(-5,4,-6,1,10,13,M.Red)
  box(-5,9,-5,1,4,11,M.Glass)
  box(-5,9,0,1,4,1,M.Black)
  for (const s of [-1,1]) {
    const z=7*s
    box(-18,3,z,37,5,1,M.Red)
    box(-18,7,z,37,1,1,M.RedLight)
    box(-18,8,z,13,1,1,M.Tin)
    box(-19,5,s*6,1,3,1,M.Tail)
    box(-18,5,s<0?-6:5,12,1,2,M.RedDark)
    box(-16,5,s<0?-6:4,7,3,3,M.Iron)
    box(-5,8,z,15,1,1,M.Red)
    box(-5,9,z,13,5,1,M.Glass)
    box(-5,9,z,2,5,1,M.Red)
    box(-3,8,z,2,1,1,M.Tin)
    box(-7,8,6*s,1,7,1,M.Iron)
    box(-8,8,6*s,1,3,1,M.Steel)
    box(-19,4,s*6,1,1,1,M.Tin)
  }
  box(-7,14,-6,1,1,13,M.Iron)
  for (const z of [-6,-3,2,5]) box(-7,15,z,1,1,2,M.Glow)
  interior(box,1,4,M.Rubber)
  windscreen(box,10,9,7,[0,1,2,3,3],M.Red)
  box(-5,14,-6,13,1,13,M.RedDark)
  box(-4,14,-5,11,1,11,M.Red)
  nose(box,20,6,7,M.Red)
  box(9,8,-6,10,1,13,M.Red)
  box(9,4,-5,4,4,11,M.Steel)
  box(10,8,-2,7,1,5,M.RedLight)
  wheels(box,'pickup',7,3)
}

function van(box) {
  chassis(box,'van',20,7,3)
  box(-19,3,-6,1,13,13,M.White)
  box(-20,3,-6,1,1,13,M.Black)
  box(-20,4,-2,1,1,5,M.White)
  box(-19,5,0,1,11,1,M.Steel)
  box(-20,7,-1,1,1,1,M.Iron)
  box(-18,4,-6,20,1,13,M.Wood)
  box(2,4,-6,1,12,13,M.Cream)
  box(2,10,-3,1,3,7,M.Glass)
  for (const s of [-1,1]) {
    const z=s*7
    box(-18,3,z,37,6,1,M.White)
    box(-18,5,z,36,1,1,M.Iron)
    box(-18,9,z,32,7,1,M.White)
    box(-17,9,z,18,3,1,M.Orange)
    box(-17,8,z,18,1,1,M.Yellow)
    box(-14,12,z,9,1,1,M.Orange)
    box(-16,13,z,9,1,1,M.Orange)
    box(4,9,z,10,6,1,M.Glass)
    box(4,8,z,2,1,1,M.Black)
    box(-19,9,s<0?-5:1,1,5,5,M.Glass)
    box(-19,4,s*6,1,4,1,M.Tail)
    box(-19,8,s*6,1,1,1,M.Orange)
    box(-17,5,s<0?-6:5,9,2,2,M.Roof)
  }
  box(0,6,7,1,9,1,M.Steel)
  box(-2,7,7,2,1,1,M.Black)
  box(-15,14,7,16,1,1,M.Tin)
  interior(box,7,4,M.TealDark)
  windscreen(box,16,9,7,[0,1,1,2,2,3,4],M.White)
  box(-18,16,-6,32,1,13,M.White)
  box(-17,17,-5,26,1,11,M.Cream)
  nose(box,20,6,7,M.White)
  box(15,8,-6,4,1,13,M.White)
  for (const x of [-13,6]) box(x,18,-6,1,1,13,M.Black)
  for (const z of [-4,0]) box(-17,19,z,28,1,1,M.Tin)
  for (let x=-16;x<11;x+=3) box(x,19,-3,1,1,3,M.Steel)
  for (const x of [-13,6]) box(x,20,-4,1,1,5,M.Orange)
  wheels(box,'van',7,2)
}

// Local jobs are visible in the cargo, roof fittings and colours. Every
// crate, lens and strap is a normal voxel in the same moving body.
function outfit(box,type,n) {
  if(type==='pickup') {
    // At the cinema the pickup carries film cans. The builders have a
    // toolbox, a bundle of planks or delivery crates secured with straps.
    if(n===0) {
      for(const x of [-16,-10]) {
        box(x,5,-2,4,2,5,M.Tin)
        box(x,7,-1,4,1,3,M.Roof)
        box(x+1,7,0,2,1,1,M.Cream)
      }
    } else if(n===1) {
      for(let y=5;y<9;y++) for(let z=-2;z<3;z+=2) box(-18,y,z,11,1,2,(y+z)%2?M.Wood:M.Plank)
      for(const x of [-16,-10]) box(x,9,-2,1,1,6,M.Yellow)
    } else {
      box(-16,5,-3,9,5,6,n===2?M.Teal:M.Yellow)
      box(-16,9,-3,9,1,6,M.Iron)
      for(const x of [-15,-10]) box(x,6,3,2,3,1,M.Tin)
      box(-14,10,-1,5,1,2,M.Black)
      box(-13,10,0,3,1,1,M.Tin)
    }
  } else if(type==='hatch' && n===1) {
    // Taxi light and a continuous chequered belt.
    box(-8,12,-2,2,2,5,M.Yellow)
    box(-7,13,-1,1,1,3,M.Glow)
    for(const z of [-6,6]) for(let x=-13;x<=12;x++) box(x,5,z,1,1,1,x%2?M.Black:M.Cream)
  } else if(type==='hatch' && n===2) {
    for(const x of [-9,3]) box(x,12,-5,1,1,11,M.Iron)
    box(-10,13,-4,15,2,9,M.Roof)
    box(-9,15,-3,13,1,7,M.Blue)
    for(const x of [-7,1]) box(x,16,-3,1,1,7,M.Orange)
  } else if(type==='hatch' && n===3) {
    for(const z of [-4,3]) box(-13,11,z,3,2,2,M.Black)
    box(-13,13,-5,2,1,11,M.RedDark)
    box(-13,14,-3,1,1,7,M.Tail)
  } else if(type==='van') {
    // Visible through the rear glazing and when tearing away the side.
    for(const s of [-1,1]) {
      const row=s<0?-6:3
      for(const x of [-17,-10,-3]) box(x,5,row,1,9,4,M.Iron)
      for(const y of [7,11]) {
        box(-17,y,row,15,1,4,M.Plank)
        for(let x=-16;x<-3;x+=7) {
          box(x,y+1,row,5,2,4,n?M.Teal:M.Orange)
          box(x+2,y+2,row,1,1,4,M.Cream)
        }
      }
      if(n===2) {
        box(-16,9,s*7,12,6,1,M.White)
        box(-12,9,s*7,2,6,1,M.Teal)
        box(-14,11,s*7,6,2,1,M.Teal)
      }
    }
  }
}

const paintwork={
  hatch:[[M.Teal,M.TealDark,M.TealLight],[M.Yellow,M.Orange,M.Cream],[M.Blue,M.Roof,M.Tin],[M.Red,M.RedDark,M.RedLight]],
  pickup:[[M.Red,M.RedDark,M.RedLight],[M.Blue,M.Roof,M.Tin],[M.Yellow,M.Orange,M.Cream],[M.Teal,M.TealDark,M.TealLight]],
}

// A tiny scratch grid gives the physics, mesh and damage code a single
// material for each occupied location, even where details cut into panels.
export function buildCar(type,variant=0) {
  const grid=new Uint8Array(41*17*21)
  function box(x,y,z,w,h,d,id) {
    for (let j=y;j<y+h;j++) for (let k=z;k<z+d;k++) {
      const first=x+20+41*(k+8+17*j)
      grid.fill(id,first,first+w)
    }
  }
  if (type==='hatch') hatch(box)
  else if (type==='pickup') pickup(box)
  else if (type==='van') van(box)
  else throw new RangeError('Unknown car model '+type)
  if(variant>0) {
    const sets=paintwork[type]
    const from=sets?.[0]??[M.Orange,M.Yellow], to=sets?.[variant]??(variant===1?[M.Blue,M.TealLight]:[M.Teal,M.TealDark])
    for(let i=0;i<grid.length;i++) {
      const p=from.indexOf(grid[i])
      if(p!==-1) grid[i]=to[p]
    }
  }
  outfit(box,type,variant)
  const cells=[]
  for (let y=0,i=0;y<21;y++) for (let z=-8;z<=8;z++) for (let x=-20;x<=20;x++,i++)
    if (grid[i]) cells.push([x,y,z,steel[grid[i]]])
  return cells
}
