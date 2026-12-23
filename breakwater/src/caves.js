import { M, steel } from './materials.js'

const {sin,cos,min,max,round,floor,abs}=Math
const bed=-36
const step=x=>max(bed,min(0,-2*(floor((x-220)/4)+1)))
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
// Centre of the natural fissure between the mine and the drain.
function fault(z) {
  return round(318-30*ease((z-404)/59)-11*ease((z-506)/59)+35*ease((z-565)/51)+
    4*sin(z*.13)*ease((z-400)/24)*ease((612-z)/18))
}

function excavate({box}) {
  // The stairwell follows the slope. The last tread meets the gallery
  // at the same elevation as the sewer. Keep solid rock over every turn.
  box(187,0,373,29,25,23,M.Air)
  for(let x=208;x<292;x+=2) {
    const y=step(x)
    for(let z=370;z<398;z+=2) {
      const a=abs(z-383), roof=y+27-round(.044*a*a)
      box(x,y,z,2,roof-y,2,M.Air)
      if(x>=214) box(x,roof,z,2,3,2,(x+z)%8===0?M.Stone:M.Slate)
      if(x>=216) box(x,y-1,z,2,1,2,x%4===0?M.Plank:M.Stone)
    }
  }

  // The union of two chambers and an irregular tube. Two-cell terraces
  // make the large changes of section readable in the light of a lamp.
  const cuts=[]
  for(let z=350;z<644;z+=2) {
    const cx=fault(z+1)
    const radius=14+1.6*sin(z*.147)+2.2*sin(z*.259)+1.2*cos(z*.461)+2*ease((z-568)/10)*ease((600-z)/10)
    for(let x=238;x<384;x+=2) {
      if(x<292 && z<410) continue
      const mine=1-((x-317)/31)**2-((z-383)/31)**2
      const grotto=1-((x-287)/43)**2-((z-491)/42)**2
      const tube=z>=378 && z<622?1-((x+1-cx)/radius)**2:-1
      const bend=1-((x-311)/23)**2-((z-621)/18)**2
      const r=max(mine,grotto,tube,bend)
      const n=sin(x*.25+z*.14)+.73*cos(z*.34-x*.13)+.52*cos(x*.61+z*.31)
      const drain=x>=312 && abs(z-621)<11
      if(r+n*.064<0 && !drain) continue
      let h=min(32,round(16+10*r+1.6*n+7*max(grotto,mine,0)))
      if(drain) h=max(24,h)
      if(z>=370 && z<398 && x<=302) h=max(23,h)
      const top=bed+h
      // Only line the exposed margin. A final air pass opens the seams
      // between adjacent strata and leaves the soil above undisturbed.
      if(x<374) {
        const a=round(4*sin(x*.084)+3*sin(z*.09))
        box(x-2,bed,z-2,6,9+a,6,M.Shale)
        box(x-2,bed+9+a,z-2,6,2,6,n>1?M.Rust:M.Loam)
        box(x-2,bed+11+a,z-2,6,11,6,M.Stone)
        box(x-2,bed+22+a,z-2,6,13-a,6,M.Slate)
      }
      cuts.push([x,z,h,top,n])
    }
  }
  for(const [x,z,h,top,n] of cuts) {
    box(x,bed,z,2,h,2,M.Air)
    box(x,bed-1,z,2,1,2,n>1.3?M.Gravel:n<-.9?M.Slate:M.Stone)
    box(x,top,z,2,1,2,n>1?M.Stone:M.Slate)
  }
  // Remove the lip where the first layer of slate meets the stairs.
  box(290,bed,373,4,22,22,M.Air)
  box(336,bed,612,48,24,20,M.Air)
}

// The visible portal is cut into a bank below the picnic shelter.
function portal({box,beam,lamp}) {
  for(const s of [-1,1]) {
    const z=s===1?396:367
    for(let j=0;j<5;j++) {
      const x=198+4*j,h=6+j*5
      box(x,0,z,4,h,5,j%2?M.Slate:M.Stone)
      box(x,h,z,4,1,5,j===3?M.Moss:M.Turf)
    }
    const a=384+s*11-1
    box(205,0,a,5,24,3,M.Timber)
    box(205,0,a,5,4,3,M.Iron)
    box(204,3,a,1,1,3,M.Yellow)
    box(204,6,a,1,1,3,M.Yellow)
    beam(206,15,a,206,21,a-s*6,M.Wood,2)
  }
  box(204,22,369,8,4,30,M.Timber)
  box(203,26,368,13,2,32,M.Slate)
  box(206,28,370,11,1,28,M.Moss)
  for(let j=0;j<13;j++) {
    const z=371+2*j
    box(207,29,z,7,j%4+1,2,j%2?M.Turf:M.Moss)
    if(j%3===0) box(203,27,z,5,2,2,M.Fern)
  }
  // Crossed pick and handle on a weathered enamel plate.
  box(203,22,379,1,8,10,M.Iron)
  beam(202,23,381,202,28,386,M.Yellow)
  beam(202,23,386,202,28,381,M.Yellow)
  box(202,28,380,1,1,3,M.Cream)
  box(202,28,385,1,1,3,M.Cream)
  box(204,21,380,2,1,8,M.Steel)
  box(204,20,381,2,1,6,M.Lamp)
  lamp(205,17,384,4,0xffbb70)
  // Braced timber sets sit on full-width treads.
  for(let x=216;x<292;x+=16) {
    const y=step(x)
    for(const z of [372,394]) {
      box(x,y,z,3,23,2,M.Timber)
      box(x,y,z,3,3,2,M.Iron)
      beam(x,y+15,z,x,y+21,z+(z<384?6:-6),M.Wood,2)
    }
    box(x,y+22,371,3,3,26,M.Timber)
    box(x,y+21,380,3,1,8,M.Iron)
    box(x+1,y+20,381,1,1,6,M.Glow)
    if(x===248) lamp(x+1,y+16,384,5,0xffbc74)
  }
}

function mine(g) {
  const {box,beam,lamp}=g.of(steel)
  // An ore tub on a short siding, the level haulage track and timber
  // pads sunk flush in the floor so they don't obstruct the exit.
  for(let x=298;x<344;x+=4) box(x,bed-1,366,2,1,15,M.Timber)
  for(const z of [368,377]) box(298,bed-1,z,47,1,1,M.Steel)
  for(const x of [324,335]) for(const z of [368,377]) {
    box(x,bed,z-1,4,4,2,M.Iron)
    box(x+1,bed+1,z-2,2,2,4,M.Tin)
  }
  box(322,-32,367,19,2,12,M.Steel)
  box(321,-30,366,21,6,14,M.TealDark)
  for(const z of [365,380]) {
    box(320,-25,z,23,2,1,M.Iron)
    for(const x of [322,327,334,340]) box(x,-30,z,1,6,1,M.Teal)
  }
  for(let j=0;j<12;j++) {
    const x=322+j*7%16,z=367+j*3%9
    box(x,-24,z,4,1+j%4,3,j%5===0?M.Rust:M.Slate)
    if(j%4===1) box(x,-23+j%4,z,2,1,2,M.Glow)
  }
  for(const x of [301,337]) {
    for(const z of [372,395]) {
      box(x,bed,z,3,27,3,M.Timber)
      box(x,bed,z,3,4,3,M.Iron)
      beam(x,-20,z,x,-12,z+(z<384?7:-7),M.Plank,2)
    }
    box(x,-12,371,3,3,28,M.Wood)
  }
  box(302,-11,385,36,1,1,M.Iron)
  box(317,-15,385,1,5,1,M.Iron)
  box(315,-15,383,5,1,5,M.Teal)
  box(316,-17,384,3,2,3,M.Lamp)
  lamp(317,-19,385,6,0xffb961)
}

function seam(g) {
  const {box,beam,lamp}=g.of(steel)
  // Thin bedding near the surface lets roots curl down through cracks.
  for(let z=420;z<610;z+=19) {
    const s=z%2?1:-1,x=fault(z)+s*8
    box(x,-17,z,2,16,2,M.Bark)
    beam(x,-14,z,x-s*4,-17,z+4,M.Timber)
    beam(x+1,-13,z,x+3,-16,z-5,M.Bark)
    box(x+3,-18,z-5,1,3,1,M.Moss)
  }
  for(let i=0;i<55;i++) {
    const z=410+i*71%198,s=i%2?1:-1
    const a=abs(z-492)
    const x=fault(z)+s*(a<33?16+i%11:z>574&&z<595?14:11+i%2)
    const h=7+i*13%9
    const c=i%4===0?M.Sand:M.Stone
    if(i%3) {
      box(x-2,bed,z-2,5,4,5,M.Slate)
      box(x-1,bed+4,z-1,3,h-4,3,c)
      box(x,bed+h,z,1,3,1,c)
    } else {
      box(x-2,-10,z-2,5,8,5,M.Slate)
      box(x-1,-h-4,z-1,3,h-5,3,c)
      box(x,-h-7,z,1,3,1,c)
    }
  }
  // Faceted copper-green veins with smaller warm inclusions.
  for(const [x,z,h] of [[265,498,20],[277,506,9],[313,477,14],[307,502,11],[272,482,12],
                          [319,431,8],[267,553,8],[289,566,10],[296,615,8]]) {
    box(x-4,bed,z-4,9,3,9,M.Slate)
    for(let k=-1;k<=1;k++) {
      const t=k===0?h:floor(h*.6)+k,u=x+k*3,v=z-k*2
      beam(u,bed+2,v,u+k*2,bed+t,v-k*2,k?M.Teal:M.TealLight,2)
      box(u+k*2,bed+t+2,v-k*2,1,2,1,k<0?M.Tin:M.Glow)
      if(!k) box(u+2,bed+4,v,1,t-4,1,M.Tin)
    }
  }
  lamp(279,-22,493,7,0x68eaff)
}

function drain({box,beam,lamp}) {
  // Brick reinforcement and pipe clamps mark the change to the sewer.
  for(const x of [342,361,379]) {
    for(const z of [611,630]) {
      box(x,bed,z,3,24,3,M.Brick)
      box(x,bed,z,3,4,3,M.Concrete)
      beam(x,-18,z,x,-13,z+(z<622?5:-5),M.Concrete,2)
    }
    box(x,-13,612,3,2,20,M.Brick)
    box(x,-14,619,3,1,6,M.Iron)
    box(x+1,-15,620,1,1,4,M.Lamp)
  }
  box(338,-20,614,44,2,2,M.Rust)
  for(const x of [343,362,380]) box(x,-21,613,1,4,4,M.Iron)
  lamp(350,-19,622,6,0xffcb82)
}

export function caves(g) {
  excavate(g)
  portal(g)
  mine(g)
  seam(g)
  drain(g)
}
