import { M, steel } from './materials.js'
import { treePit, pot, flowers } from './garden.js'
import { plantTrees } from './trees.js'

// +Z faces the approaching driver, -X faces the pedestrian crossing.
// The tinted lenses and visor lips share the destructible pole geometry.
function signal(g,stop) {
  const {box,sub}=g.of(steel)
  box(-1,0,-1,4,3,4,M.Iron)
  box(0,3,0,2,30,2,M.Steel)
  box(-1,3,-1,4,1,4,M.Tin)
  box(-1,32,-1,4,1,4,M.Iron)
  box(-2,18,1,6,14,2,M.Tin)
  box(-2,19,3,6,12,1,M.Black)
  const lenses = stop ? [M.TealDark,M.Timber,M.Tail] : [M.TealLight,M.Timber,M.RedDark]
  for (let i=0;i<3;i++) {
    const y=19+i*4
    box(-1,y,4,4,2,1,lenses[i])
    box(0,y+2,4,2,1,1,lenses[i])
    box(-2,y+3,4,6,1,2,M.Iron)
  }
  const cross=sub(0,0,1,3)
  cross.box(-1,8,1,4,5,2,M.Yellow)
  cross.box(0,9,3,2,2,1,M.Iron)
  cross.box(-2,16,1,6,9,2,M.Black)
  cross.box(-2,25,1,6,1,4,M.Iron)
  const lens=stop?M.TealLight:M.Tail
  cross.box(0,22,3,2,2,1,lens)
  cross.box(0,19,3,2,3,1,lens)
  cross.box(-1,20,3,4,1,1,lens)
  for (const x of [-1,2]) {
    cross.box(x,18,3,1,2,1,lens)
    cross.box(stop?x:x<0?0:1,17,3,1,1,1,lens)
  }
}

const letters = {
  A:[2,5,7,5,5], C:[3,4,4,4,3], E:[7,4,6,4,7], I:[7,2,2,2,7],
  K:[5,5,6,5,5], M:[5,7,5,5,5], N:[5,7,7,7,5], R:[6,5,6,5,5], T:[7,2,2,2,2],
}

function directions(g,left,right) {
  const {box}=g.of(steel)
  box(-1,0,-1,3,4,3,M.Concrete)
  box(0,4,0,1,30,1,M.Steel)
  for (const side of [-1,1]) {
    const y=side>0?24:14
    box(-14,y,1,29,9,1,M.White)
    box(-14,y+1,2,29,7,1,M.Blue)
    let x=side>0?-13:-9
    for (const letter of side>0?right:left) {
      letters[letter].forEach((bits,row)=>{
        for (let i=0;i<3;i++) if (bits & (4>>i)) box(x+i,y+6-row,2,1,1,1,M.White)
      })
      x+=4
    }
    for (let dy=-2;dy<=2;dy++) box(side*(13-Math.abs(dy)),y+4+dy,2,1,1,1,M.White)
  }
}

function hydrant(g) {
  const {box}=g.of(steel)
  box(-2,0,-2,5,1,5,M.Iron)
  box(-1,1,-1,3,8,3,M.Red)
  box(-1,3,-1,3,1,3,M.White)
  box(-3,5,-1,7,2,3,M.RedDark)
  for (const x of [-4,4]) box(x,5,-1,1,2,3,M.Tin)
  box(-2,8,-2,5,1,5,M.RedDark)
  box(-1,9,-1,3,1,3,M.RedLight)
  box(0,10,0,1,1,1,M.Tin)
  for (const x of [-7,6]) {
    box(x,0,0,2,6,2,M.TealDark)
    box(x,4,0,2,1,2,M.White)
  }
}

export function streets(g,world) {
  // The western pair sit between the existing utility poles. Keep both
  // zebra crossings and the central lanes clear even at visor height.
  signal(g.sub(542,0,167,2),false)
  signal(g.sub(618,0,165,1),true)
  signal(g.sub(618,0,243),false)
  signal(g.sub(542,0,241,3),true)
  directions(g.sub(387,0,157,3),'CINEMA','MARKET')
  directions(g.sub(629,0,317),'MARKET','CINEMA')
  hydrant(g.sub(619,0,64,3))
  hydrant(g.sub(541,0,293,1))
  hydrant(g.sub(487,0,242,2))
  function clear(x,z) {
    for(let i=x-8;i<=x+8;i++) for(let k=z-8;k<=z+8;k++) {
      for(let y=0;y<35;y++) if(world.get(i,y,k)) return false
    }
    return true
  }
  for(const [x,z,r,color] of [[115,333,1,M.Red],[627,774,3,M.Blue],[986,1005,3,M.Teal]]) {
    telephone(g.sub(x,0,z,r),color)
  }
  const furniture=[
    [115,102,1],[202,354,3],[534,711,1],[534,963,1],[627,375,3],[627,564,3],
    [627,1026,3],[898,690,1],[898,1005,1],[986,291,3],[986,375,3],[986,711,3],
    [210,732,1],[302,963,3],[302,1068,3],[986,1089,3],[534,1089,1],[898,837,1],
  ]
  for(const [i,[x,z,r]] of furniture.entries()) {
    if(!clear(x,z)) continue
    const site=g.sub(x,0,z,r)
    if(i%3===0) parking(site,M.Teal)
    if(i%3===1) {
      recycling(site.sub(-5,0,0),M.Blue)
      recycling(site.sub(4,0,0),M.Yellow)
    }
    if(i%3===2) barricade(site)
  }
  // Alternate signal orientations on the cross streets. Leave doorways
  // and loading platforms intact when the corner is already occupied.
  for(const x of [257,580,942]) for(const z of x===942?[204,482,622,898]:[622,898]) {
    // At the boulevard crossings the pedestrian visor reaches five cells
    // back towards the road. Keep even its lip behind the kerb.
    const r=z===622 ? 41 : 40
    for(const [dx,dz,rot] of [[-r,-r,2],[r,-r,1],[r,r,0],[-r,r,3]]) {
      if(clear(x+dx,z+dz)) signal(g.sub(x+dx,0,z+dz,rot),!!(rot%2))
    }
    for(const dx of [-70,70]) {
      const dz=dx>0?42:-42
      if(clear(x+dx,z+dz)) hydrant(g.sub(x+dx,0,z+dz))
    }
  }
  boulevard(g)
}

// Keep the full crowns outside the two kerbs, including the lowest
// hanging birch leaves. The arena's north facade reaches its pavement,
// so the trees there stand across the street beside the workshop.
function boulevard(g) {
  const rows = [
    ['birch',[[45,574,56],[436,574,58],[694,574,59],[877,667,56],[1066,672,49]]],
    ['linden',[[126,572,58],[382,672,57]]],
    ['maple',[[152,670,58],[364,574,57],[1032,672,58]]],
    ['cherry',[[730,573,56]]],
  ]
  for(const [kind,sites] of rows) {
    for(const [x,z] of sites) treePit(g.sub(x,0,z),x+z)
    plantTrees(g,kind,sites)
  }
  // The fabrics face east and west, in the line of sight down the road.
  for(const x of [174,334,656,771,1136]) pennant(g.sub(x,0,580,1),M.Teal)
  for(const x of [87,465]) pennant(g.sub(x,0,664,3),M.Red)
  florist(g.sub(94,0,572))
}

function pennant({box},colour) {
  box(-1,0,-1,4,2,4,M.Iron)
  box(0,2,0,2,9,2,M.TealDark)
  box(0,11,0,1,37,1,M.Steel)
  for(const y of [2,9,23,44]) box(0,y,0,2,1,2,M.Tin)
  box(0,45,0,14,1,1,M.TealDark)
  box(0,48,0,1,1,1,M.Yellow)
  // The cloth hangs from two loops. A fold crosses a white sail, a
  // square-cut sun and a twin-pointed hem above the footpath.
  for(const x of [3,11]) box(x,43,0,1,2,1,M.Cream)
  for(let x=2;x<=12;x++) {
    const hem=24+Math.max(0,4-Math.abs(x-7))
    const fold=x>=9 ? 1:0
    box(x,hem,fold,1,44-hem,1,colour)
    box(x,hem,fold,1,1,1,M.Yellow)
    box(x,30,fold,1,1,1,M.TealDark)
  }
  box(8,28,1,1,16,1,colour===M.Teal?M.TealDark:M.RedDark)
  box(3,38,0,3,3,1,M.Yellow)
  for(let j=0;j<4;j++) {
    box(4+j,33,0,1,1+j*2,1,M.White)
    box(9+j,33,1,1,4-j,1,M.Cream)
  }
  box(4,31,0,5,1,1,M.Cream)
  box(8,31,1,4,1,1,M.Cream)
}

// A wheeled flower cart off the east side of the station entrance.
// The roof has two pitches, with the longer one shading the bouquets.
function florist({box,sub,beam}) {
  for(const x of [-10,10]) {
    box(x,2,-6,1,1,12,M.Iron)
    for(const z of [-6,5]) {
      box(x-1,0,z,3,5,1,M.Rubber)
      box(x-2,1,z,5,3,1,M.Rubber)
      box(x,2,z,1,1,1,M.Tin)
    }
    box(x,3,-4,1,2,9,M.Timber)
  }
  box(-13,4,-5,27,3,11,M.TealDark)
  box(-13,7,-5,27,2,11,M.Teal)
  box(-14,9,-6,29,1,13,M.Plank)
  for(let x=-12;x<=12;x+=4) box(x,5,6,1,4,1,M.Wood)
  for(const x of [-13,13]) {
    box(x,10,-4,1,16,1,M.Timber)
    box(x,10,5,1,12,1,M.Timber)
    beam(x,17,5,x,22,0,M.Wood)
    box(x,22,-7,1,1,15,M.Wood)
    box(x,23,-2,1,3,1,M.Wood)
  }
  box(-14,25,-2,29,1,1,M.Timber)
  for(let strip=0;strip<11;strip++) {
    const x=-16+strip*3,cloth=strip%2?M.White:M.RedLight
    for(let k=0;k<8;k++) {
      const y=26-Math.abs(k-3)
      box(x,y,-8+k*2,3,2,2,cloth)
    }
    box(x,20,7,3,3,1,cloth)
    box(x+1,19,7,1,1,1,cloth)
  }
  // A stepped display leaves the lower pots visible in front of the
  // tall stems. Tins and wrapping paper sit beside the cash box.
  box(-12,10,-5,25,3,5,M.Wood)
  box(-12,13,-5,25,1,5,M.Plank)
  for(const [i,x] of [-9,-3,3,9].entries()) {
    box(x-1,14,-4,3,3,3,i%2?M.Tin:M.TealLight)
    box(x-2,16,-4,5,1,3,M.Steel)
    flowers(sub(x,17,-3),i*27+9)
  }
  for(const [i,x] of [-9,-3,3].entries()) pot(sub(x,10,3),1+i*2)
  box(7,10,1,5,3,4,M.Iron)
  box(7,12,5,5,1,1,M.Tin)
  box(8,13,1,3,2,1,M.Black)
  box(9,14,2,2,1,1,M.TealLight)
  box(6,10,5,4,1,2,M.Cream)
  // A copper watering can on the side shelf.
  box(-17,6,-3,4,1,7,M.Timber)
  box(-16,7,-2,3,4,3,M.Rust)
  beam(-15,8,1,-15,11,4,M.Orange)
  box(-15,11,-2,1,1,3,M.Iron)
}

// A handset on a cord, three rows of keys and a backlit directory. The
// switch is the red button on the face immediately below the display.
function telephone(g,color) {
  const {box,beam}=g.of(steel)
  box(-5,0,-4,11,1,9,M.Iron)
  for(const x of [-5,5]) {
    box(x,1,-4,1,20,1,color)
    box(x,1,4,1,20,1,color)
    box(x,1,-3,1,4,7,color)
    box(x,5,-3,1,14,7,M.Glass)
    box(x,12,-3,1,1,7,color)
  }
  box(-4,1,-4,9,20,1,M.TealDark)
  box(-5,19,-4,11,2,9,color)
  box(-6,21,-5,13,1,11,M.Iron)
  box(-4,19,5,9,1,1,M.Glow)
  box(-4,7,-3,9,1,4,M.Tin)
  box(-2,8,-3,6,9,3,M.Steel)
  box(-1,14,0,4,2,1,M.Black)
  box(-1,15,0,3,1,1,M.TealLight)
  for(let y=9;y<=13;y+=2) for(const x of [-1,1,3]) box(x,y,0,1,1,1,M.Cream)
  box(3,11,0,1,1,1,M.Tail)
  box(-3,10,-1,1,6,1,M.Black)
  for(const y of [10,15]) box(-4,y,0,2,1,1,M.Rubber)
  beam(-4,10,0,-4,8,-1,M.Black)
  box(-4,8,-1,3,1,1,M.Black)
}

function parking(g,color) {
  const {box}=g.of(steel)
  box(-2,0,-2,5,1,5,M.Concrete)
  box(-1,1,-1,3,8,3,M.Iron)
  box(-2,8,-1,5,8,3,color)
  box(-1,12,2,3,3,1,M.Black)
  box(-1,13,2,2,1,1,M.TealLight)
  box(-1,10,2,3,1,1,M.Tin)
  box(0,9,3,2,2,1,M.Cream)
  box(-2,16,-2,5,1,5,M.Steel)
  box(0,17,0,1,4,1,M.Iron)
  box(-3,20,0,7,8,1,M.Blue)
  box(-1,21,1,1,6,1,M.White)
  box(0,26,1,2,1,1,M.White)
  box(0,23,1,2,1,1,M.White)
  box(1,24,1,1,2,1,M.White)
}

function recycling(g,color) {
  const {box}=g.of(steel)
  for(const x of [-3,2]) box(x,0,-2,2,2,2,M.Rubber)
  box(-3,2,-2,7,6,6,M.TealDark)
  box(-3,5,4,7,1,1,color)
  box(-4,8,-3,9,1,8,color)
  box(-2,9,-2,5,1,6,color)
  box(-1,10,0,3,1,1,M.Black)
  box(-1,5,5,3,1,1,M.White)
  box(-2,8,5,5,1,1,M.Black)
}

function barricade({box}) {
  for(const x of [-5,5]) {
    box(x-1,0,-3,3,2,7,M.Rubber)
    box(x,2,0,1,10,1,M.Iron)
    box(x-1,11,0,3,2,1,M.Yellow)
    box(x,12,1,1,1,1,M.Glow)
  }
  for(const y of [3,8]) {
    box(-7,y,1,15,3,1,M.White)
    for(let i=0;i<3;i++) for(const x of [-6,-1,4]) box(x+i,y+i,1,2,1,1,M.Red)
  }
}
