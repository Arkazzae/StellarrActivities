import { frame, forklift, forkBounds, pallet, drum, crate, pine } from './harbour.js'
import { hotel } from './hotel.js'
import { shops } from './shops.js'
import { M } from './materials.js'
import { lampCells } from './fixtures.js'

// Riveted tank at the disused mill. The upper cage, roof, sign and braces
// bear only on four separate shoes. The ladder starts above the shoes.
function tank({box,beam,lamp,sub}) {
  for(const x of [-18,15]) for(const z of [-18,15]) {
    box(x-2,0,z-2,8,7,8,M.Brick)
    box(x-1,7,z-1,6,2,6,M.Concrete)
    box(x,9,z,4,76,4,M.Iron)
    box(x,9,z,4,5,4,M.Yellow)
    box(x,14,z,4,2,4,M.Black)
  }
  for(const side of [-18,16]) {
    for(let i=0;i<3;i++) {
      const y=17+i*22
      box(-18,y,side,37,2,3,M.TealDark)
      box(side,y,-18,3,2,37,M.TealDark)
      for(const a of [-16,16]) {
        beam(a,y+2,side+1,-a,y+22,side+1,M.Steel,2)
        beam(side+1,y+2,a,side+1,y+22,-a,M.Steel,2)
      }
    }
  }
  for(const x of [-4,3]) box(x,17,18,1,71,2,M.Iron)
  for(let y=17;y<88;y+=3) box(-4,y,19,8,1,1,M.Yellow)
  box(-28,84,-28,57,2,57,M.TealDark)
  for(let j=0;j<4;j++) {
    const rail=sub(0,0,0,j)
    rail.box(-28,93,28,57,1,1,M.Iron)
    for(let x=-28;x<=28;x+=7) rail.box(x,86,28,1,7,1,M.Iron)
  }
  for(let y=86;y<=143;y++) {
    const roof=y>130, radius=roof?Math.max(1,26-(y-131)*2):24
    const stripe=y>=99 && y<=115
    const rim=[86,87,98,116,129,130].includes(y)
    for(let z=-radius;z<=radius;z++) {
      const w=Math.min(radius,Math.round(Math.sqrt(radius*radius-z*z)))
      const id=roof?M.Roof:rim?M.Iron:stripe?M.Cream:M.Red
      const inner=radius-2
      if(y===86 || y===130 || Math.abs(z)>=inner) box(-w,y,z,w*2+1,1,1,id)
      else {
        const a=Math.round(Math.sqrt(inner*inner-z*z))
        for(const x of [-w,a]) box(x,y,z,w-a+1,1,1,id)
      }
    }
  }
  for(let i=0;i<16;i++){
    const t=i*Math.PI/8
    box(Math.round(24*Math.cos(t)),87,Math.round(24*Math.sin(t)),1,44,1,M.Timber)
  }
  box(-1,144,-1,3,6,3,M.Steel)
  box(-1,150,-1,3,2,3,M.Tail)
  for(const a of [-1,1]){
    box(a*6,83,23,2,1,3,M.Lamp)
  }
  lamp(6,80,23,6,0xffac55)
}

// Street furniture uses the same editable field as the masonry.
function seat({box}) {
  for(const x of [1,15]){
    box(x,0,0,2,10,1,M.Iron)
    box(x,0,4,2,4,1,M.Iron)
    box(x,3,0,2,1,5,M.Iron)
  }
  for(let z=0;z<5;z++) box(0,4,z,19,1,1,z%2?M.Wood:M.Plank)
  box(0,7,0,19,1,1,M.Wood)
  box(0,9,0,19,2,1,M.Wood)
}
function flowers({box},seed) {
  box(0,0,0,17,4,6,M.Concrete)
  box(1,4,1,15,1,4,M.Timber)
  for(let x=1;x<16;x++){
    const h=2+Math.floor(seed()*4),z=1+Math.floor(seed()*4)
    box(x,5,z,1,h,1,M.Leaf)
    box(x,h+5,z,1,1,1,[M.Red,M.Yellow,M.White][x%3])
  }
}
function shelter({box,sub,lamp}) {
  for(let x=0;x<3;x++){
    box(1+x*15,1,0,14,20,1,M.Glass)
    box(x*15,0,0,1,23,2,M.TealDark)
    box(x*15,9,0,15,1,1,M.Tin)
  }
  box(45,0,0,1,23,2,M.TealDark)
  for(const x of [0,45]){
    box(x,1,1,1,20,10,M.Glass)
    box(x,0,11,1,23,2,M.TealDark)
  }
  box(-1,22,-1,48,2,16,M.Teal)
  box(-1,22,14,48,1,1,M.Cream)
  box(5,21,5,29,1,1,M.Lamp)
  lamp(20,18,6,5)
  seat(sub(5,0,2))
  box(31,4,1,12,16,1,M.Steel)
  box(32,5,2,10,14,1,M.Cream)
  for(let y=6;y<19;y+=2) box(33,y,2,6+y%4,1,1,y%6?M.Blue:M.Red)
  box(41,24,5,1,5,1,M.Tin)
  box(37,27,5,9,9,1,M.Blue)
  box(40,29,6,3,5,1,M.Cream)
  box(39,31,6,5,2,1,M.Teal)
}

function avenue(g) {
  const {box,lamp}=g, cables=[]
  let previous
  for(const z of [38,152,265,366]){
    for(const x of [119,198]){
      box(x-1,0,z-1,4,4,4,M.Iron)
      box(x,4,z,2,48,2,M.TealDark)
      box(x-1,9,z-1,4,2,4,M.Yellow)
    }
    const a=[119,51,z],b=[198,51,z]
    cables.push([a,b,4])
    if(previous) cables.push([previous,a,7])
    previous=a
    const x=z===152 || z===366?198:119
    box(x-3,40,z-1,8,2,4,M.Steel)
    box(x-2,39,z,6,1,2,M.Lamp)
    lamp(x,36,z,7,0xffbf78)
  }
  return cables
}

function control({box},x,z) {
  box(x-1,0,z-1,4,3,4,M.Steel)
  box(x,3,z,2,6,2,M.Iron)
  box(x-2,8,z-1,6,5,4,M.Yellow)
  box(x-2,8,z+3,6,1,1,M.Black)
  box(x,10,z+3,2,2,1,M.Tail)
  box(x-2,12,z+3,6,1,1,M.Black)
  return [x,11,z+3]
}
export function buildDistrict(world) {
  const lights=[],g=frame(world,lights)
  let seed=31786
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  hotel(g,world)
  const hotelLights=lights.length
  const lamps=lampCells(world,153,325,20,149,160)
  shops(g,world)
  forklift(g.sub(forkBounds.x,0,forkBounds.z+17,1))
  const cables=avenue(g)
  tank(g.sub(328,0,246))
  shelter(g.sub(212,0,298,3))
  for(const [x,z,r] of [[288,167,2],[346,182,2],[108,265,1],[9,300,1],[239,338,0],[44,246,0]]) {
    seat(g.sub(x,0,z,r))
    flowers(g.sub(x,0,z,r).sub(23,0,0),random)
  }
  for(const [x,z,h] of [[24,220,53],[48,256,57],[25,292,64],[56,331,71],[78,350,55],[44,362,52],
    [356,42,63],[350,65,56],[368,94,71],[323,164,50],[282,345,64],[340,360,61],[365,305,74]]) pine(g,x,z,h,random)
  for(const [x,z] of [[49,223],[305,297],[321,304],[222,234],[313,188]]) {
    pallet(g,x,0,z)
    crate(g,x+1,2,z)
    drum(g,x+11,0,z+8,M.Teal)
  }
  const controls=[control(g,177,278),control(g,277,309)]
  return {district:true,spawn:{x:19.85,z:39.25,yaw:.4,pitch:.257},lights,cables,hotelLights,lamps,controls,targets:[]}
}
