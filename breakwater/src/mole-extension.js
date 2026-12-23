import { M } from './materials.js'
import { frame } from './harbour.js'
import { sign } from './lettering.js'

// What can be seen from Copper Mole but not reached: the town across the
// water, the bridge to it, a freighter at anchor and the outer breakwater.
const paint=[M.Brick,M.Cream,M.TealDark,M.Yellow,M.RedDark,M.White,M.Blue,M.RedLight]
const {floor,abs,round,sqrt,max}=Math

function house({box},x,w,h,d,seed) {
  const wall=paint[seed%8], roof=seed%3?M.Roof:M.RedDark, front=0
  box(x,0,-d,w,h,d,wall)
  box(x-1,0,-1,w+2,5,3,M.Stone)
  box(x-1,h-1,-1,w+2,2,3,M.Cream)
  for(let y=9;y+12<h;y+=21) for(let u=5;u+9<w;u+=15) {
    box(x+u,y,front-1,8,12,1,(u*7+y*3+seed)%5===0?M.Glow:M.TealDark)
    box(x+u-1,y-1,front,10,1,1,M.Cream)
    box(x+u+4,y,front,1,12,1,wall===M.White?M.Blue:M.White)
  }
  if(seed%4===1) { box(x,h,-d,w,3,d,roof); return }
  for(let i=0;i<w/2+2;i++) box(x-2+i,h+floor(i*.8),-d-1,w+4-2*i,1,d+2,roof)
  box(x+7,h+4,-d+8,7,24,8,M.Brick)
}

function town(g) {
  const {box,sub,beam}=g
  // Quay wall, promenade and the fronts along it.
  box(-520,-8,-230,1620,9,232,M.Concrete)
  box(-520,-8,0,1620,10,4,M.Stone)
  for(let x=-500;x<1090;x+=52) {
    box(x,2,-3,2,34,2,M.TealDark)
    box(x-2,34,-4,6,3,5,M.Lamp)
  }
  let x=-500
  for(let i=0;x<1040;i++) {
    const w=46+(i*29)%38, h=54+(i*47)%66
    if(x<340 && x+w>250) { x=346; continue }
    house(sub(0,1,-34),x,w,h,60+(i*13)%30,i*5+3)
    x+=w+(i%4===3?26:0)
  }
  x=-480
  for(let i=0;x<1040;i++) {
    const w=50+(i*17)%44
    house(sub(0,1,-140),x,w,86+(i*59)%74,60,i*7+1)
    x+=w+4
  }
  // Church and a gantry over the ferry berth.
  const c=sub(520,1,-128)
  c.box(-16,0,-16,33,150,33,M.Stone)
  for(let i=0;i<34;i++) { const r=17-floor(i/2); c.box(-r,150+i,-r,2*r+1,1,2*r+1,M.TealDark) }
  for(const y of [40,80,120]) c.box(-5,y,17,11,22,1,M.TealDark)
  c.box(-7,122,18,15,15,1,M.Cream)
  c.box(0,184,0,1,12,1,M.Yellow)
  for(const u of [-330,-270]) for(const z of [-26,-6]) box(u,1,z,5,96,5,M.Yellow)
  box(-350,97,-26,110,6,25,M.Yellow)
  box(-300,97,-20,7,6,120,M.Yellow)
  box(-298,60,80,2,37,2,M.Iron)
  box(-312,46,72,30,14,14,M.RedLight)
  for(const [u,z] of [[-430,-18],[180,-16],[760,-20]]) {
    for(let k=0;k<3;k++) box(u+k*24,1,z,22,16,14,[M.Red,M.Teal,M.Orange][k])
  }
}

function hills({box}) {
  for(const [cx,cz,rx,rz,h] of [[-260,-1130,420,190,210],[360,-1180,460,210,280],[900,-1120,380,180,190]]) {
    for(let y=0;y<h;y+=10) {
      const k=sqrt(1-y/h), w=round(rx*k), d=round(rz*k)
      box(cx-w,y-8,cz-d,2*w,10,2*d,y%30===10?M.Pine:y>h*.7?M.Moss:M.Turf)
    }
  }
}

function bridge(g) {
  const {box,beam}=g
  // Four stone piers and a pair of shallow steel bows.
  box(262,-4,-566,68,4,566,M.Concrete)
  for(const x of [260,328]) {
    box(x,0,-566,4,3,566,M.Cream)
    for(let z=-560;z<-4;z+=9) box(x+1,3,z,1,8,1,M.Iron)
    box(x+1,10,-566,2,1,566,M.Iron)
  }
  for(const z of [-150,-290,-430]) {
    box(256,-14,z-9,80,12,18,M.Stone)
    for(const x of [254,330]) { box(x,0,z-6,8,26,12,M.Stone); box(x+2,26,z-3,4,5,6,M.Glow) }
  }
  for(let k=0;k<4;k++) for(const x of [257,332]) {
    const z=-10-k*140
    for(let i=0;i<14;i++) beam(x,round(34*(1-((i-7)/7)**2)),z-i*10,x,round(34*(1-((i-6)/7)**2)),z-(i+1)*10,M.TealDark,3)
    for(let i=2;i<13;i+=2) box(x+1,1,z-i*10,1,round(34*(1-((i-7)/7)**2)),1,M.Steel)
  }
}

function freighter(g) {
  const {box,sub}=g
  for(let y=-8;y<26;y++) {
    const grow=floor((y+8)/5)
    box(0-grow*2,y,-24,300+grow*4,1,49,y<2?M.RedDark:y>23?M.White:M.Black)
    for(let i=1;i<9;i++) for(const s of [0,1]) box(s?300+grow*2+i*4-4:-grow*2-i*4,y,-24+i*3,4,1,49-i*6,y<2?M.RedDark:y>23?M.White:M.Black)
  }
  box(6,26,-20,288,1,41,M.Rust)
  box(236,26,-18,48,44,37,M.White)
  for(const y of [36,50,62]) for(let z=-14;z<16;z+=8) box(235,y,z,1,5,5,M.TealDark)
  for(const s of [-19,19]) for(const y of [36,50]) for(let x=242;x<280;x+=9) box(x,y,s,5,5,1,M.Glow)
  box(230,70,-22,60,2,45,M.Cream)
  box(252,72,-7,16,26,15,M.RedLight)
  box(251,88,-8,18,5,17,M.White)
  for(const x of [70,160]) { box(x,26,-2,5,70,5,M.Yellow); g.beam(x,92,0,x+44,58,0,M.Yellow,3) }
  for(const [x,z,k] of [[20,-14,0],[20,2,1],[46,-14,2],[96,-14,1],[96,2,3],[122,-14,0],[184,-14,2],[184,2,1]])
    for(let j=0;j<1+(x+k)%3;j++) box(x,27+j*15,z,24,14,14,[M.Red,M.Teal,M.Orange,M.Blue][(k+j)%4])
  sign(sub(60,12,25),'COPPER STAR',2,M.White)
}

function breakwater(g) {
  const {box,sub}=g
  // Tumbled blocks, piled by a fixed rule so that the outline stays rough.
  for(let i=0;i<74;i++) {
    const x=-260+i*16, bend=round(abs(i-37)**1.6*.16)
    const z=300+bend, h=6+(i*37)%7
    box(x,-8,z-(i*13)%6,17,8+h,30+(i*7)%9,i%4?M.Stone:M.Slate)
    if(i%3===0) box(x+3,h,z+8,10,5,10,M.Concrete)
    if(i%5===2) box(x+5,-8,z-14,12,11,12,M.Slate)
  }
  const t=sub(924,0,520)
  t.box(-12,-8,-12,25,16,25,M.Stone)
  for(let y=8;y<70;y++) { const r=y<20?8:6; t.box(-r,y,-r,2*r+1,1,2*r+1,(y>>4)&1?M.White:M.Teal) }
  t.box(-9,70,-9,19,2,19,M.Iron)
  t.box(-4,72,-4,9,9,9,M.Lamp)
  t.box(-6,81,-6,13,3,13,M.TealDark)
}

function buoys({box}) {
  for(const [x,z,id] of [[690,120,M.Red],[720,430,M.Teal],[-110,300,M.Red],[-90,520,M.Teal],[200,690,M.Red]]) {
    box(x-5,-7,z-5,11,5,11,id)
    box(x-3,-2,z-3,7,9,7,id)
    box(x-1,7,z-1,3,7,3,M.Iron)
    box(x-1,14,z-1,3,3,3,M.Lamp)
  }
}

export function moleSurroundings(field) {
  const g=frame(field,[])
  town(g.sub(0,0,-566))
  hills(g)
  bridge(g)
  freighter(g.sub(760,0,260,1))
  breakwater(g.sub(0,0,560))
  buoys(g)
}
