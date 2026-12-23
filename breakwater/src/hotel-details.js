import { flowerBox } from './garden.js'
import { M, steel } from './materials.js'

// Guest possessions occupy the same corner in the mirrored rooms, leaving
// a clear aisle between the hall door, bed and writing desk.
function tripod({ beam, box }, height) {
  for (const [x,z] of [[-4,-3],[4,-3],[0,4]]) beam(x,0,z,0,height,0,M.Wood)
  box(-1,height,-1,3,2,3,M.Iron)
}

function stillLife({ box, beam }) {
  // A half-finished painting of the water tower on a folding easel.
  for (const s of [-1,1]) beam(4,17,0,4,0,s*5,M.Wood)
  beam(4,16,0,8,0,0,M.Wood)
  box(2,5,-6,4,1,13,M.Timber)
  box(3,6,-5,1,10,11,M.White)
  box(3,7,-4,1,8,9,M.TealLight)
  box(3,7,-4,1,2,9,M.TealDark)
  box(3,13,-4,1,2,2,M.Glow)
  for(const z of [-1,1]) box(3,9,z,1,3,1,M.Iron)
  box(3,11,-1,1,3,3,M.Red)
  box(3,12,-1,1,1,3,M.Cream)
  for (const [i,color] of [M.Red,M.Teal,M.Yellow,M.White].entries()) {
    box(2,6,i*2-4,1,1,1,color)
    box(1,0,6+i*2,2,2,2,M.Steel)
    box(1,2,6+i*2,2,1,2,color)
  }
}

function camera(g) {
  const { box } = g
  tripod(g,10)
  box(-1,12,-3,4,4,7,M.Black)
  box(0,16,-1,2,1,3,M.Steel)
  box(-3,12,-1,2,3,3,M.Iron)
  box(-4,12,-1,1,3,3,M.Glass)
  box(-4,14,-1,1,1,1,M.White)
  box(-1,15,-3,1,1,1,M.Tail)
  box(-2,0,7,6,3,8,M.Timber)
  for(const z of [8,13]) box(-2,0,z,6,4,1,M.Black)
  box(-2,2,10,1,1,2,M.Yellow)
}

function train({ box }) {
  // Tiny closed circuit, locomotive, coal tender and two passenger cars.
  for (const x of [-2,3]) box(x,0,-9,1,1,19,M.Steel)
  for (const z of [-9,9]) box(-2,0,z,6,1,1,M.Steel)
  for (const [x,z,id] of [[-2,-6,M.Red],[-2,0,M.Timber],[3,6,M.Teal],[3,0,M.Blue]]) {
    for (const a of [z-2,z+2]) box(x-1,1,a,3,1,1,M.Black)
    box(x-1,2,z-2,3,2,5,id)
    if (id===M.Red) {
      box(x-1,4,z+1,3,2,2,M.RedDark)
      box(x,4,z-2,1,2,1,M.Black)
    } else if (id!==M.Timber) {
      box(x-1,3,z-1,3,1,3,M.Cream)
      box(x-1,4,z-2,3,1,5,M.Roof)
    }
  }
}

function drinks({ box }) {
  box(0,0,-6,7,8,13,M.Timber)
  box(0,1,-5,1,6,11,M.TealDark)
  box(-1,5,3,1,1,2,M.Yellow)
  box(-1,8,-7,9,1,15,M.Plank)
  box(1,9,-5,4,4,4,M.Tin)
  box(2,13,-4,2,1,2,M.Black)
  box(2,10,-1,1,3,1,M.Black)
  box(2,12,-6,1,1,1,M.Steel)
  for (const z of [2,5]) {
    box(0,9,z-1,3,1,3,M.Cream)
    box(1,10,z,1,1,1,M.White)
    box(4,9,z,2,3,2,M.Glass)
    box(4,10,z,2,1,2,M.Blue)
    box(5,12,z,1,2,1,M.White)
  }
}

function strings({ box, beam }) {
  // A six-string in a cradle beside a small combo amp.
  box(0,0,-8,6,7,8,M.Black)
  box(0,1,-7,1,5,6,M.Steel)
  for(const z of [-7,-5,-3]) box(0,5,z,1,1,1,M.Yellow)
  for(const z of [2,6]) beam(0,0,z,5,4,4,M.Iron)
  box(2,1,2,3,7,5,M.Plank)
  for(const z of [1,7]) box(2,2,z,3,3,1,M.Wood)
  box(2,5,3,1,2,3,M.Timber)
  box(3,8,4,2,9,1,M.Timber)
  box(2,2,4,1,13,1,M.Cream)
  box(2,15,3,2,3,3,M.Wood)
  for(const z of [3,5]) box(2,16,z,1,1,1,M.Tin)
}

function tailoring({ box, beam }) {
  // Clothes rail, pressed shirts, scarf and a pair of shoes under the hems.
  for(const z of [-7,7]) {
    box(0,0,z,7,1,1,M.Timber)
    box(3,1,z,1,16,1,M.Steel)
  }
  box(3,16,-7,1,1,15,M.Iron)
  for(const [z,id] of [[-5,M.Teal],[-2,M.White],[1,M.RedDark]]) {
    for(const x of [0,6]) beam(3,15,z,x,13,z,M.Wood)
    box(0,10,z,7,4,2,id)
    box(1,5,z,5,6,2,id)
    box(0,10,z,1,1,2,M.Cream)
  }
  box(2,6,4,1,11,2,M.Yellow)
  box(3,9,4,1,8,2,M.Yellow)
  for(const z of [-4,-1]) {
    box(-1,0,z,5,1,2,M.Black)
    box(1,1,z,3,1,2,M.Timber)
  }
}

const belongings = [stillLife, camera, train, drinks, strings, tailoring]
export function guestRoom({sub,box}, room, color) {
  const model = belongings[room]
  model(sub(room===1||room===2 ? 36 : 33,0,57))
  // Wall-mounted rods and pleated curtains, partly drawn in occupied rooms.
  for (const z of [9,33,57]) {
    box(0,22,z-1,2,1,17,M.Timber)
    for (const end of [0,1]) {
      const w = 2+(room+z+end)%4
      const start = z+(end ? 15-w : 0)
      box(0,4,start,1,18,w,color)
      box(1,4,start+end*(w-1),1,18,1,color)
      box(0,11,start,2,1,w,M.Plank)
    }
  }
}

export function balconyGarden({ box, sub }, x, y) {
  // Two window boxes hang off each iron balustrade.
  for(const offset of [2,20]) {
    const a=x+offset
    flowerBox(sub(a,y+3,11),11,a*83+y)
    for(const i of [1,9]) box(a+i,y+3,10,1,4,1,M.Iron)
  }
  const a=x===6?x+23:x+8
  box(a,y,5,2,6,2,M.Iron)
  box(a-2,y+6,3,6,1,6,M.Cream)
  box(a-1,y+7,4,2,2,2,M.White)
  box(a+2,y+7,6,1,3,1,M.Teal)
}

// The garden rests only on its four piers. Nothing here contacts either
// the hotel behind it or the ground at the bottom of the marquee.
export function marquee(g) {
  const {box, beam}=g.of(steel)
  box(8,23,27,48,2,3,M.Timber)
  box(8,23,29,48,1,6,M.TealDark)
  box(10,22,30,44,1,6,M.Teal)
  box(12,21,35,40,1,1,M.Plank)
  for(const x of [11,49]) beam(x,24,29,x,22,35,M.Yellow)
  for(let x=14;x<51;x+=3) box(x,22,36,1,1,1,M.Lamp)
  for(const x of [5,58]) {
    box(x-1,15,27,3,2,4,M.Iron)
    box(x-2,15,30,5,1,5,M.TealDark)
    box(x-1,10,31,3,5,3,M.Lamp)
    for(const a of [x-2,x+2]) box(a,10,32,1,5,1,M.Iron)
    box(x-2,9,30,5,1,5,M.TealDark)
    box(x,8,32,1,1,1,M.Yellow)
  }
  // Individually striped fabric shades on the breakfast and dining levels.
  for(const y of [28,84]) for(const x of [4,24,44]) {
    for(const a of [x,x+15]) beam(a,y+11,28,a,y+17,35,M.Timber)
    for(let i=0;i<8;i++) {
      const id=i%2?M.Cream:M.Teal
      for(let j=0;j<4;j++) box(x+i*2,y+20-j,28+j*2,2,1,3,id)
      box(x+i*2,y+15,36,2,3,1,id)
    }
  }
  for(const x of [0,60]) {
    box(x,110,24,4,1,3,M.Timber)
    box(x+1,112,23,2,16,2,M.Steel)
    beam(x+1,128,24,x+1,112,12,M.Steel)
  }
}

export function housekeeping({box}) {
  for (const x of [0,6]) for (const z of [1,12]) {
    box(x,0,z,1,2,2,M.Black)
    box(x,2,z,1,9,1,M.Steel)
  }
  for (const y of [2,7,11]) box(0,y,0,7,1,14,M.TealDark)
  for (const z of [2,8]) for(let y=3;y<=6;y++) box(0,y,z,6,1,4,y%2?M.White:M.Cream)
  box(1,8,2,5,3,10,M.Plank)
  for (const [z,id] of [[2,M.Blue],[5,M.Red],[9,M.Glass]]) {
    box(2,12,z,2,3,2,id)
    box(2,15,z,1,1,1,M.White)
    box(1,16,z,2,1,1,M.Tin)
  }
  box(1,3,14,5,8,4,M.Sand)
  box(0,10,14,7,1,4,M.Timber)
}

export function telescope(g) {
  const {box,beam} = g.of(steel)
  tripod(g,8)
  for(const x of [-2,1]) {
    box(x,9,0,2,4,2,M.TealDark)
    beam(x,12,-3,x,14,5,M.Tin,2)
    box(x,12,-4,2,2,1,M.Black)
    box(x,14,6,2,2,1,M.Glass)
  }
  box(-2,12,0,5,2,2,M.Teal)
}
