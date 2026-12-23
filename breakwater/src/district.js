import { Earth } from './earth.js'
import { caves } from './caves.js'
import { sewers } from './sewers.js'
import { waterfront } from './waterfront.js'
import { flowers, tuft, treePit } from './garden.js'
import { plantTrees } from './trees.js'
import { oldtown } from './oldtown.js'
import { campus } from './campus.js'
import { shipyard } from './shipyard.js'
import { streets } from './streets.js'
import { east } from './east.js'
import { south } from './south.js'
import { EAST, WEST } from './geography.js'
import { hills } from './hills.js'
import { sites } from './sites.js'
import { surroundings } from './extension.js'
import { SCALE } from './world.js'
import { portDetails } from './port-details.js'
import { buildHarbour, frame, forklift, forkBounds, pallet, drum, crate } from './harbour.js'
import { hotel } from './hotel.js'
import { shops } from './shops.js'
import { M, steel } from './materials.js'
import { lampCells } from './fixtures.js'

// Riveted tank at the disused mill. The upper cage, roof, sign and braces
// bear only on four separate shoes. The ladder starts above the shoes.
function tank(g) {
  const {box,beam,lamp,sub}=g.of(steel)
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
  // The inspection hatch and its return pipe hang from the upper cage.
  // The lowest elbow must remain clear of the retracting feet.
  box(-7,81,-7,15,3,15,M.Iron)
  box(-3,77,-3,7,5,7,M.Steel)
  box(-2,24,-2,5,53,5,M.Teal)
  for(const y of [26,39,58,75]) {
    box(-3,y,-3,7,2,7,M.Iron)
    for (const x of [-3,3]) for(const z of [-3,3]) box(x,y+2,z,1,1,1,M.Tin)
  }
  box(-14,22,-2,17,5,5,M.TealDark)
  box(-15,22,-3,2,6,7,M.Steel)
  box(-11,21,0,2,3,17,M.TealDark)
  box(-11,20,16,2,5,6,M.Steel)
  const wheel=sub(-10,22,22)
  wheel.box(-5,0,0,11,1,1,M.Red)
  wheel.box(0,-5,0,1,11,1,M.Red)
  for (const s of [-1,1]) {
    wheel.box(s*5,-2,0,1,5,1,M.RedLight)
    wheel.box(-2,s*5,0,5,1,1,M.RedLight)
    for (const t of [-1,1]) wheel.beam(s*5,t*2,0,s*2,t*5,0,M.Red)
  }
  // Double-sided mill emblem and a sight glass on the service side.
  for(const turn of [1,3]) {
    const f=sub(0,107,0,turn)
    for(const s of [-1,1]) {
      f.box(s*8-1,-5,22,3,11,3,M.TealDark)
      f.beam(s*7,5,24,0,-2,24,M.TealDark,2)
    }
    f.box(-3,-6,24,7,1,1,M.Teal)
  }
  box(11,89,20,4,36,3,M.Iron)
  box(12,90,23,2,33,1,M.Glass)
  box(12,90,23,2,22,1,M.TealLight)
  for(let y=91;y<=123;y+=4) box(14,y,23,2,1,1,M.Cream)
  lamp(6,80,23,6,0xffac55)
}

// Street furniture uses the same editable field as the masonry.
export function seat({box}) {
  for(const x of [1,15]){
    box(x,0,0,2,10,1,M.Iron)
    box(x,0,4,2,4,1,M.Iron)
    box(x,3,0,2,1,5,M.Iron)
  }
  for(let z=0;z<5;z++) box(0,4,z,19,1,1,z%2?M.Wood:M.Plank)
  box(0,7,0,19,1,1,M.Wood)
  box(0,9,0,19,2,1,M.Wood)
}
export function planter({box,sub},seed) {
  box(0,0,0,17,4,6,M.Concrete)
  box(1,4,1,15,1,4,M.Timber)
  for(const x of [3,13]) flowers(sub(x,5,3),seed+x)
  tuft(sub(8,5,3),seed)
}
function shelter(g) {
  const {box,sub,lamp}=g.of(steel)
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
  // Route display, a folded newspaper and the yellow ticket validator.
  box(2,16,1,25,5,2,M.TealDark)
  for(let x=4;x<25;x+=4) {
    box(x,18,3,4,1,1,M.Cream)
    box(x,17,3,2,3,1,x===12?M.Yellow:M.White)
  }
  box(16,5,4,6,1,3,M.Cream)
  box(16,5,4,6,1,1,M.Red)
  box(20,5,5,2,1,2,M.Steel)
  box(1,8,7,3,7,4,M.Yellow)
  box(4,12,8,1,2,2,M.TealDark)
  box(4,10,7,1,1,4,M.Black)
  box(4,9,7,2,1,4,M.Tin)
  for (const x of [3,20,37]) box(x,23,1,2,1,12,M.TealDark)
}

function avenue(g) {
  const {box,lamp}=g.of(steel), cables=[]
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

export function control({box},x,z) {
  box(x-1,0,z-1,4,3,4,M.Steel)
  box(x,3,z,2,6,2,M.Iron)
  box(x-2,8,z-1,6,5,4,M.Yellow)
  box(x-2,8,z+3,6,1,1,M.Black)
  box(x,10,z+3,2,2,1,M.Tail)
  box(x-2,12,z+3,6,1,1,M.Black)
  return [x,11,z+3]
}
export function buildDistrict(field) {
  field.site ??= sites.mill
  const dx = WEST*SCALE
  const lights=[],g=frame(field,lights,dx)
  // The town builders share the hotel survey origin. Translate its
  // sampling and structural records by exactly the same amount as geometry.
  const world={
    building:(x,...args)=>field.building(dx+x,...args),
    get:(x,y,z)=>field.get(dx+x,y,z),
  }
  hotel(g,world)
  const hotelLights=lights.length
  const lamps=lampCells(field,dx+153,dx+325,20,149,160)
  shops(g,world)
  forklift(g.sub(forkBounds.x,0,forkBounds.z+17,1))
  const cables=avenue(g)
  tank(g.sub(328,0,246))
  shelter(g.sub(212,0,298,3))
  for(const [x,z,r] of [[288,167,2],[346,182,2],[108,265,1],[9,300,1],[239,338,0],[44,246,0]]) {
    seat(g.sub(x,0,z,r))
    planter(g.sub(x,0,z,r).sub(23,0,0),x*391+z)
  }
  const trees={
    spruce:[[24,220,53],[25,292,64],[56,331,71],[44,362,52],[356,42,63],[368,94,71],[365,305,74]],
    birch:[[48,256,57],[78,350,55],[350,65,56]],
    maple:[[323,164,50],[340,360,61]],
    pine:[[282,345,64]],
  }
  for(const [kind,sites] of Object.entries(trees)) {
    for(const [x,z] of sites) treePit(g.sub(x,0,z),x+z)
    plantTrees(g,kind,sites)
  }
  for(const [x,z] of [[49,223],[305,297],[321,304],[222,234],[313,188]]) {
    pallet(g,x,0,z)
    crate(g,x+1,2,z)
    drum(g,x+11,0,z+8,M.Teal)
  }
  const controls=[control(g,177,278),control(g,277,309)]
  const eastStart=lights.length
  const landmarks=[{x:218,z:255,title:'Hotel Square'}]
  for(const area of [east,south,shipyard,oldtown,campus]) {
    const district=area(g,world)
    cables.push(...district.cables)
    landmarks.push(...district.landmarks)
  }
  streets(g,world)
  // Adjacent spans can share a pin, so translate copies.
  for(const span of cables) for(let i=0;i<2;i++) {
    const [x,y,z]=span[i]
    span[i]=[x+dx,y,z]
  }
  for(const point of landmarks) point.x+=dx
  const harbour=buildHarbour(field,EAST*SCALE,lights)
  portDetails(field,harbour)
  cables.push(...harbour.cables)
  const shore=frame(field,lights)
  landmarks.push(...harbour.landmarks,...hills(field,shore),waterfront(shore))
  field.earth=new Earth(field)
  caves(shore)
  sewers(shore)
  landmarks.push({x:26*SCALE,z:48*SCALE,title:'Mine Entrance'},
    {x:612,z:300,title:'Sewer Steps'},{x:1537,z:692,title:'East Drain'})
  return {eastStart,landmarks,spawn:{x:WEST+19.85,z:39.25,yaw:.4,pitch:.257},lights,cables,hotelLights,lamps,controls,harbour,
    surroundings,parking:parking(harbour),steam:[WEST+8.98,1.64,21.18],
    ...switchboard(field,{eastStart,hotelLights,lamps,controls,harbour})}
}

function parking({fork}) {
  return [['lift',WEST*SCALE+forkBounds.x,forkBounds.z],
    ...[['hatch',17.75,37.25,0],['pickup',74.5,42,0],['van',60,23.5,Math.PI/2],['hatch',70.5,61,Math.PI],
      ['pickup',86,27.5,-Math.PI/2],['van',115.75,16,Math.PI],['hatch',119.75,48,0],['pickup',74.5,91,0],
      ['van',30,95,Math.PI],['hatch',52,110.25,Math.PI/2],['pickup',126,114.25,-Math.PI/2]]
      .map(([type,x,z,yaw])=>[type,WEST+x,z,yaw]),
    ['lift',fork.x,fork.z]]
}

// What each button of the town is wired to, in cells of the world.
function switchboard(world,{eastStart:start,hotelLights,lamps,controls,harbour:{firstLight,offset,lamps:hall}}) {
  const dx=WEST*SCALE, quay=offset-dx
  const buttons=[
    ['gallery',controls[0],'Retract winter garden supports'],
    ['tower',controls[1],'Retract water tower supports'],
    ['light',[254,11,109],'Turn off hotel lights','Turn on hotel lights'],
    ['power',[450,11,116],'Turn off power station lights','Turn on power station lights'],
    ['projector',[688,39,96],'Turn off projector','Turn on projector'],
    ['bell',[159,16,427],'Ring the tram bell'],
    ['hoist',[663,11,458],'Release the hoist'],
    ['phone',[115,11,330],'Call Arena 94'],
    ['phone',[627,11,777],'Call the clinic'],
    ['phone',[986,11,1008],'Call Hotel Square'],
    ['organ',[110,13,811],'Play the organ'],
    ['piano',[180,9,84],'Play the piano'],
    ['score',[803,11,854],'Drop the scoreboard'],
    ['crane',[1044,11,287],'Drop the container'],
    ['coffee',[70,14,165],'Brew coffee'],
    ['vinyl',[74,11,57],'Start the record player','Stop the record player'],
    ['hall',[quay+203,11,201],'Turn off Hall 07 lights','Turn on Hall 07 lights'],
    ['horn',[quay+317,11,336],'Sound the harbor horn'],
  ].map(([key,[x,y,z],...labels])=>[key,[x+dx,y,z],...labels])
  const film=lampCells(world,dx+628,dx+750,15,161,92)
  // Save the film colours once. Switching the projector on can only
  // relight surviving pixels of the physical screen.
  for(let x=dx+651;x<dx+727;x++) for(let y=10;y<48;y++) {
    const id=world.get(x,y,21)
    if(id && id!==M.Black) film.push([x,y,21,id])
  }
  return {
    buttons,
    circuits:{
      light:{start:0,end:hotelLights,cells:lamps},
      hall:{start:firstLight,end:firstLight+4,cells:hall},
      power:{start,end:start+2,cells:lampCells(world,dx+393,dx+531,9,153,160)},
      projector:{start:start+2,end:start+4,cells:film},
    },
    pins:{
      hoist:[[dx+697,32,462,2,1,2]],
      crane:[[dx+1016,80,314,2,1,2]],
      score:[[dx+731,20,848,3,4,3],[dx+783,20,848,3,4,3]],
    },
    shoes:{
      gallery:{title:'Hotel',y:5,at:[[211,114],[262,114],[211,134],[262,134]].map(([x,z])=>[x+dx,z])},
      tower:{title:'Water tower',y:9,at:[[310,228],[343,228],[310,261],[343,261]].map(([x,z])=>[x+dx,z])},
    },
    keys:[dx+179,8,76],
  }
}
