import { M, masonry, steel } from './materials.js'
import { sign } from './lettering.js'

// Absolute survey grid, 8 cells/metre. Inside a gallery local Y=0 is the
// walking surface, +Z runs down the drain, and X crosses its two kerbs.
const floor=-36

function steps(g) {
  const {box,sub,lamp}=g.of(steel)
  // Clear a 14-cell-wide stair. The first eleven treads are open to the
  // sky, the rest have a stepped soffit below the pavement.
  box(-9,-38,0,18,38,54,M.Concrete)
  for(let i=0;i<18;i++) {
    const z=3*i,y=-2*(i+1),top=i<11?0:y+21
    box(-7,y,z,14,top-y,3,M.Air)
    box(-7,y-1,z,14,1,1,i%3?M.Tin:M.Yellow)
    for(const x of [-8,7]) {
      box(x,y,z,1,3,3,M.TealDark)
      box(x,y+3,z,1,1,3,M.TealLight)
      box(x,y+8,z,1,1,3,M.Iron)
      if(i%3===0) box(x,y+5,z+1,1,2,2,M.Glow)
    }
  }
  // Wrap the drop on three sides. A lit enamel panel faces arriving
  // pedestrians without crossing their path at head height.
  for(const x of [-9,7]) {
    box(x,0,0,2,2,35,M.Concrete)
    box(x,2,0,2,1,35,M.TealDark)
    for(const z of [0,11,22,33]) box(x,3,z,2,7,2,M.Teal)
    for(const y of [6,10]) box(x,y,0,2,1,35,M.TealDark)
    box(x,3,0,2,2,2,M.Yellow)
    box(x,11,0,2,2,2,M.Glow)
    box(x,13,0,2,1,2,M.TealDark)
  }
  box(-7,0,33,14,3,2,M.Concrete)
  box(-9,3,33,18,8,2,M.TealDark)
  box(-9,11,33,18,1,2,M.Yellow)
  sign(sub(-1,5,32,2),'DOWN',1,M.White)
  box(-3,-8,40,6,2,2,M.Iron)
  box(-2,-9,40,4,1,2,M.Lamp)
  lamp(0,-12,40,6,0xffcb76)
}

function hoop(g,colour) {
  const {box}=g.of(steel)
  // Radial voussoirs follow the shallow, five-stepped brick crown.
  for(const x of [-10,9]) {
    box(x,0,0,1,18,2,M.Stone)
    box(x,1,0,1,3,2,M.Concrete)
    box(x,13,0,1,2,2,colour)
  }
  for(let i=0;i<5;i++) {
    const y=18+i
    box(-10+i,y,0,2,2,2,M.Concrete)
    box(8-i,y,0,2,2,2,M.Concrete)
  }
  box(-5,23,0,10,1,2,M.Stone)
  box(-1,22,0,2,2,2,M.Cream)
}

function valve(g) {
  const {box}=g.of(steel)
  box(0,-3,-1,2,7,3,M.Steel)
  box(1,0,0,3,1,1,M.Iron)
  for(const a of [-3,3]) {
    box(4,a,-2,1,1,5,M.Red)
    box(4,-2,a,1,5,1,M.Red)
    box(4,a<0?-2:2,-2,1,1,5,M.RedDark)
  }
  box(4,-3,0,1,7,1,M.Red)
  box(4,0,-3,1,1,7,M.Red)
  box(4,0,0,1,1,1,M.Tin)
}

function gallery(g,length,colour,lights) {
  const {box,sub,lamp}=g.of(masonry)
  box(-11,-1,0,22,26,length,M.Brick)
  box(-10,0,0,20,19,length,M.Air)
  for(let j=1;j<=5;j++) box(-10+j,18+j,0,20-2*j,1,length,M.Air)
  box(-10,-1,0,20,1,length,M.Concrete)
  for(const x of [-11,10]) {
    box(x,0,0,1,5,length,M.Stone)
    box(x,5,0,1,1,length,M.Cream)
    box(x,13,0,1,2,length,colour)
  }
  // A shallow runnel on the left leaves a continuous flat centreline.
  box(-7,-2,0,3,1,length,M.TealDark)
  box(-7,-1,0,3,1,length,M.Air)
  box(-4,-1,0,1,1,length,M.Stone)
  box(-10,8,0,2,3,length,M.Rust)
  box(-10,16,0,1,1,length,M.Steel)
  box(9,8,0,1,1,length,M.Black)
  box(9,10,0,1,1,length,M.Steel)
  for(let z=12;z<length-9;z+=48) {
    hoop(sub(0,0,z),colour)
    box(-10,7,z,3,5,2,M.Iron)
    box(9,7,z,1,5,2,M.Tin)
    box(-7,-1,z,3,1,7,M.Iron)
    for(let i=1;i<7;i+=2) box(-7,-1,z+i,3,1,1,M.Steel)
    box(9,14,z+5,1,3,6,M.Iron)
    box(9,15,z+6,1,1,4,M.Glow)
    if(z+20<length && z%144===12) valve(sub(-10,9,z+16))
  }
  for(const z of lights) {
    box(-4,22,z-1,8,2,3,M.Iron)
    box(-3,21,z,6,1,1,M.Lamp)
    lamp(0,18,z,10.5,colour===M.Teal?0xa9dfe9:0xffbd6f)
  }
}

function panel(g,text,id) {
  const w=text.length*4+1
  g.of(steel).box(-Math.floor(w/2),-1,-1,w,7,1,id)
  sign(g,text,1,M.White)
}

// The inspection vaults are carved last. Cutting across the entire bore
// also removes projecting pipe ends at the intersection.
function chamber(g,kind) {
  const {box,sub,lamp}=g.of(steel)
  box(-19,-1,-19,38,1,38,M.Stone)
  box(-19,0,-19,38,28,38,M.Air)
  box(-19,28,-19,38,1,38,M.Brick)
  for(const x of [-17,14]) for(const z of [-17,14]) {
    box(x,0,z,3,28,3,M.Brick)
    for(const y of [0,21,24,26]) box(x-1,y,z-1,5,2,5,M.Concrete)
  }
  for(const x of [-16,15]) box(x,25,-15,2,3,30,M.Iron)
  box(-16,25,-1,32,2,2,M.TealDark)
  box(-4,24,-1,8,1,2,M.Lamp)
  lamp(0,21,0,11,kind==='centre'?0xbdf5e7:0xffbf74)
  // Settling pit with a flush, load-bearing iron grille.
  box(-6,-3,-6,12,1,12,M.TealDark)
  box(-6,-2,-6,12,2,12,M.Air)
  for(let i=-6;i<6;i+=2) box(i,-1,-6,1,1,12,M.Iron)
  for(const z of [-6,-1,5]) box(-6,-1,z,12,1,1,M.Steel)
  for(const x of [-7,6]) box(x,-1,-6,1,1,12,M.Yellow)
  if(kind==='pump') {
    // A barred intake, split manifolds and two large wheel valves.
    box(-16,0,19,32,28,2,M.Brick)
    box(-9,1,18,18,20,1,M.Black)
    for(let x=-8;x<=8;x+=2) box(x,1,17,1,20,1,M.Iron)
    for(const y of [1,9,19]) box(-10,y,16,20,2,2,M.Steel)
    for(const x of [-13,10]) {
      box(x,0,14,3,18,4,M.Teal)
      for(const y of [2,13]) box(x-1,y,13,5,2,6,M.Iron)
      box(x,16,13,3,4,6,M.Teal)
      valve(sub(x+1,9,14,1))
    }
    panel(sub(0,22,17,2),'PUMP',M.TealDark)
  } else {
    // The arrows and names hang near the rim, clear of the headroom.
    for(const [x,z,r,text] of [[-18,0,1,'GROTTO'],[17,0,3,'PORT'],[0,-18,0,kind==='centre'?'NORTH':'STAIRS']]) {
      if(kind==='east' && r!==1) continue
      const board=sub(x,18,z,r)
      panel(board,text,M.TealDark)
      for(const a of [-6,6]) board.box(a,6,-1,1,4,1,M.Iron)
    }
  }
}

export function sewers(g) {
  // In a quarter turn the last local X cell lies on the low Z side.
  // Align this portal with the cave's 20 by 24 opening at x=383.
  gallery(g.sub(384,floor,621,1),1163,M.Teal,[106,400,852])
  g.box(384,floor,612,7,24,20,M.Air)
  g.box(384,floor-1,612,7,1,20,M.Concrete)
  gallery(g.sub(612,floor,354),268,M.Blue,[123])
  gallery(g.sub(964,floor,204),695,M.Rust,[213])
  gallery(g.sub(1537,floor,622),16,M.Blue,[])
  chamber(g.sub(612,floor,622),'west')
  chamber(g.sub(964,floor,622),'centre')
  chamber(g.sub(1537,floor,622),'east')
  chamber(g.sub(964,floor,204,2),'pump')
  chamber(g.sub(964,floor,898),'pump')
  steps(g.sub(612,0,300))
  steps(g.sub(1536,0,691,2))
}
