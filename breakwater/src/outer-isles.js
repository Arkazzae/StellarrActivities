// The skerries are seen from the east. Vary their distance, aspect and
// crest height independently, leaving the water visible through the gaps.
// [centre X, centre Z, north/south radius, east/west radius, crest, rows]
const isles=[
  [-45,-36,16,14,5.2,15],
  [-31,-3,13,9,2.4,14],
  [-46,25,17,14,6.1,17],
  [-38,62,18,12,2.7,18],
  [-50,91,11,11,5.6,13],
  [-34,114,15,12,3,16],
  [-48,142,13,10,5.3,15],
  [-46,175,16,12,3.8,15],
]
const iron=0x29383c, slate=0x465459, copper=0x426760, glass=0x273c45
const red=0xc23a22, ochre=0xe29d3d, cream=0xf6ebcd, amber=0xffc165
const wood=0x73503b, plank=0x9c7951, granite=0x837d70, salt=0xb3a896
const rocks=[0x646360,0x928879,0x8a877e,0x696963,0x797470]
const grass=[0x6a7645,0x8c8549,0x647343,0x747c49,0x7d8049]
const needles=[0x1d483c,0x325746,0x2e5241,0x3a5640,0x24453c]
const tips=[0x41674c,0x436d55,0x5c7043,0x42614a,0x315946]
const leaves=[0x718445,0x768d54,0x8a8b44,0x698353,0x799448]

// A small birch with an open, wind-swept crown, or one of two conifer
// habits. Both models retain the same trunk, crown envelope and leader.
function tree(box,far,x,y,z,h,k) {
  const c=k%5, side=k%2?1:-1
  const crown=(u,b,v,w,t,d,paint)=>box(x+h*(u-w/2),y+h*b,z+h*(v-d/2),h*w,h*t,h*d,paint)
  if(k%7===0) {
    crown(0,0,0,.043,.68,.043,0xbaaf90)
    crown(.02,.53,.04*side,.42,.31,.43,leaves[c])
    crown(.025,.75,.1*side,.31,.25,.3,leaves[(c+2)%5])
    crown(0,.41,-.14*side,.29,.26,.27,0x526b3e)
    if(!far) {
      crown(.14,.66,-.05*side,.25,.24,.31,leaves[(c+1)%5])
      crown(-.08,.61,.22*side,.29,.16,.24,leaves[(c+3)%5])
      crown(.03,.46,.18*side,.27,.15,.22,0x51673c)
      crown(-.02,.36,-.045*side,.035,.16,.12,0xa59c84)
    }
    return
  }
  const r=.125+(k%4)*.014, b=k%3===0?.37:.2
  const green=needles[c]
  crown(0,0,0,.034,b+.29,.034,0x4c382d)
  crown(0,b,0,r*1.63,.65-b,r*1.72,green)
  crown(0,.6,.01*side,r*1.09,.24,r*1.11,green)
  crown(0,.82,.017*side,r*.49,.18,r*.53,tips[c])
  if(far) return
  // Exposed branch tips break up the profile on either side of the trunk.
  for(const s of [-1,1]) {
    const t=s===side?.035:0
    crown(.008,b+t,.79*r*s,r*1.21,.084,.88*r,green)
    crown(.008,.51-t,.71*r*s,r*1.19,.089,.74*r,tips[c])
    crown(.008,.673+t,.46*r*s,r*.83,.067,.63*r,needles[(c+2)%5])
  }
  crown(.57*r,b+.06,0,r*1.08,.081,r*1.38,0x244438)
  crown(.45*r,.55,.01*side,r*.87,.085,r*1.25,tips[c])
  crown(.018,.783,.02*side,r*.73,.109,r*.85,tips[c])
}

function skerry(box,far,i) {
  const [x,z,r,w,h,n]=isles[i]
  let seed=4375+i*113
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  // Lay out trees and strata before choosing detail to keep the shore
  // and every gap between treetops stable across the change of model.
  const d=2*r/n
  for(let j=0;j<n;j++) {
    const a=z-r+j*d, u=(2*j+1)/n-1
    const lobe=.81+.19*Math.sin(6*u+i*4)
    const v=Math.sqrt(1-u*u)*lobe
    const back=x-w*v-1.6*random()
    let face=x+w*v+2*random()
    let y=.46+h*v*(.75+.25*random())
    const point=i===3 && a<74 && a+d>53
    if(point) {
      face=Math.min(face,-31)
      y=Math.min(y,1.81)
    }
    const ledge=1.8+random()*1.7, lip=face+ledge
    const c=(j+3*i)%5, mid=y*(.38+.34*random())
    const wash=.4*random()-.21
    box(back,-1.34,a,face-back,y+1.05,d,rocks[c])
    box(back+.27,y-.29,a,face-back-.27,.29,d,grass[c])
    box(face-.2,-1.18,a,ledge+.2,mid+1.18,d,rocks[(c+2)%5])
    if(!far || j%2===0) box(lip-.4,-1.16,a,1.75,wash+1.16,d,0x5c5b53)
    if(!far) {
      box(lip-.69,mid*.44,a+.03,.87,mid*.51,d*.82,rocks[c])
      box(face-.48,mid-.08,a+.18,ledge*.8,.18,d*.7,grass[(c+1)%5])
      box(lip+.58,wash-.19,a+.28,1.45,.32,d*.57,rocks[(c+1)%5])
      if(c===1 || c===3) {
        const x=lip+2.42+1.3*Math.sin(j+5*i)
        box(x,-1.29,a+.2,1.42,.97,d*.51,0x474e4c)
        box(x+.21,-.32,a+.24,.89,.16,d*.38,rocks[c])
      }
      if(c!==1) {
        box(lip-.38,mid,a+.43,.56,.45,d*.38,0x7a803e)
        box(lip-.2,mid+.34,a+.55,.27,.26,d*.23,0xa09653)
      }
    }
    // Clumps on the windward slope thin out at the ends of each island.
    const group=.5+.5*Math.sin(5.1*u+2.6*i)
    const count=Math.floor(.68+2.05*v+.88*group+random()*.72)
    for(let k=0;k<count;k++) {
      const px=face-(face-back)*(k+.26+random()*.5)/count
      const pz=a+d*(.16+.68*random())
      const t=(4.8+8.9*random())*(.57+.39*group+.14*k)*(.51+.6*v)
      const id=Math.floor(random()*973)
      if(point && (px>-42 || pz>54 && pz<64)) continue
      tree(box,far,px,y-.03,pz,point?t*.56:t,id)
    }
    if(!far && !point) {
      const b=1+group*.78
      box(face-1.23,y-.06,a+.13,1.5,b*.55,d*.69,needles[c])
      box(face-.87,y+b*.4,a+.26,.91,b*.38,d*.45,leaves[(c+2)%5])
      box(face-.52,y+b*.34,a+.2,.73,b*.25,d*.26,c===1?0x9a745f:tips[c])
    }
  }
}

function lighthouse(box,far) {
  // Chamfered courses keep the bands readable even through the sea haze.
  function course(y,r,h,c,glow=0) {
    const bevel=r*.24
    box(-31-r,y,59-r+bevel,2*r,h,2*(r-bevel),c,glow)
    box(-31-r+bevel,y,59-r,2*(r-bevel),h,bevel,c,glow)
    box(-31-r+bevel,y,59+r-bevel,2*(r-bevel),h,bevel,c,glow)
  }
  course(3.12,3.49,.5,slate)
  for(let i=0;i<7;i++) {
    const r=3.21-i*.212, x=-31+r, y=3.62+i*2.15
    const paint=i===2||i===5?red:cream
    course(y,r,2.15,paint)
    if(i===0) {
      box(x,3.12,58.22,.19,2.45,1.56,iron)
      box(x+.19,3.12,58.36,.06,2.28,1.28,copper)
      box(x+.25,4.27,58.59,.05,.79,.82,amber,.67)
      box(x,5.58,58.04,.8,.15,1.92,slate)
    } else {
      box(x,y+.51,58.65,.095,1.06,.7,glass)
      if(!far) {
        box(x+.03,y+.4,58.49,.29,.12,1.02,slate)
        box(x+.09,y+1.19,58.65,.06,.076,.7,salt)
        box(-31.32,y+.51,59-r-.08,.64,1,.08,glass)
        box(-31.32,y+.51,59+r,.64,1,.08,glass)
      }
    }
  }
  course(18.67,2.41,.4,slate)
  course(19.07,2.95,.36,iron)
  course(19.43,3.13,.14,cream)
  course(19.57,1.93,.61,iron)
  course(20.18,1.85,2.13,0xffdf8d,2.35)
  course(22.31,2.27,.28,iron)
  for(let j=0;j<5;j++) course(22.59+.33*j,2.41-.43*j,.33,0x9e2c1b)
  course(24.24,.39,.39,copper)
  box(-31.075,24.63,58.925,.15,1.79,.15,iron)
  if(far) return
  for(let j=0;j<4;j++) {
    // All four sides of the lantern and watch gallery.
    const bar=(r,y,u,w,h,d,c)=>box(...[
      [-31+r,y,59+u,w,h,d,c],[-31-r-w,y,59+u,w,h,d,c],
      [-31+u,y,59+r,d,h,w,c],[-31+u,y,59-r-w,d,h,w,c],
    ][j])
    for(const a of [-1.4,-.52,.42,1.32]) bar(1.84,20.18,a,.098,2.13,.091,iron)
    for(let k=0;k<6;k++) bar(2.93,19.57,-2.36+k*.93,.073,1.1,.07,iron)
    for(const y of [20.1,20.64]) bar(2.91,y,-2.36,.11,.08,4.72,iron)
    for(const a of [-1.49,1.24]) bar(1.89,18.3,a,.79,.77,.25,iron)
    bar(1.86,21.14,-1.4,.046,.048,2.8,iron)
  }
  box(-31.16,25.32,58.17,.32,.11,1.66,iron)
  box(-31.15,26.31,58.85,.3,.28,.3,ochre)
}

function cottage(box,far) {
  // The keeper's cottage faces the player's shore, beside the tower.
  box(-39,1.92,65,8,.66,9,granite)
  box(-39,2.58,65,8,3.44,9,0xa5402c)
  const n=far?4:9
  for(let j=0;j<n;j++) {
    const a=j*4/n,b=6.02+j*2.69/n,s=2.69/n
    box(-39+a,b,65,8-2*a,s,9,0x923523)
    for(const x of [-39.49+a,-30.51-a-4/n-.52])
      box(x,b-.18,64.58,4/n+.52,s+.28,9.84,copper)
  }
  box(-35.31,8.64,64.5,.62,.22,10,iron)
  box(-36.39,7.36,71.67,1.13,2.61,.91,0x804332)
  box(-36.5,9.93,71.58,1.35,.2,1.09,slate)
  for(const z of [65.78,67.78,71.95]) {
    box(-31,3.27,z,.15,1.95,1.48,cream)
    box(-30.85,3.42,z+.13,.08,1.65,1.22,amber,.77)
    if(!far) {
      box(-30.77,3.42,z+.68,.056,1.65,.115,wood)
      box(-30.77,4.4,z+.13,.056,.104,1.22,wood)
      box(-31,3.16,z-.11,.47,.12,1.7,cream)
    }
  }
  box(-31,2.51,69.82,.16,2.71,1.64,cream)
  box(-30.84,2.51,69.99,.09,2.55,1.3,0x23504b)
  box(-31,5.22,69.42,1.57,.21,2.44,iron)
  if(far) return
  box(-30.75,3.71,70.25,.04,1.11,.78,glass)
  for(const z of [65.04,73.75]) box(-31,2.58,z,.17,3.45,.21,cream)
  for(const z of [69.54,71.57]) box(-29.73,2.53,z,.18,2.69,.16,cream)
  box(-31,2.17,69.3,1.94,.37,2.73,plank)
  box(-29.07,2.17,69.3,.48,.18,2.73,wood)
  for(let j=0;j<13;j++) box(-30.999,2.58,65.27+j*.68,.066,3.41,.07,0x87331e)
  for(const z of [64.91,74]) {
    box(-35.83,6.32,z,1.66,1.39,.09,cream)
    box(-35.65,6.44,z-.02,1.3,1.1,.13,glass)
  }
}

function landing(box,far) {
  // Two dry-stone terraces, with the tide staining their lower courses.
  for(const [x,z,h,d] of [[-26.74,54.1,3.12,10.36],[-27.46,64.46,2.18,10.09]]) {
    box(-42,-1.34,z,x+42,h+1.14,d,granite)
    box(-42,h-.2,z,x+42,.2,d,grass[2])
    if(far) continue
    for(let k=0;k<6;k++) {
      const a=z+d*k/6, w=.24+.075*((k*3)%5)
      box(x-.06,-1.13,a,w,1.31,d/6,0x525654)
      box(x-.06,.18,a,w-.07,h-.53,d/6,rocks[k%5])
      box(x-.06,h-.35,a,w+.04,.29,d/6-.02,salt)
      if(z>60 || k<2 || k>3) {
        const b=1.1+.77*Math.cos(11*k+z)
        box(x+.03,-1.26,a,w+1.2,b+1.26,d/6,rocks[(k+3)%5])
        box(x+w+.98,-1.2,a+.13,w+.78,.87+b*.76,d/6*.77,rocks[k%4])
        box(x+w+1.46,-1.23,a+.29,1.17,.97+b*.34,d/6*.71,slate)
      }
    }
  }
  box(-27.79,3.06,57.94,1.19,.06,2.12,salt)
  const n=far?5:15
  for(let i=0;i<n;i++) {
    const x=-26.6+6*i/n, y=3.12-2.7*(1+i)/n
    box(x,-.97,58,6/n,1.0+y,2,granite)
    if(far) continue
    box(x,y-.07,57.9,6/n+.065,.11,2.2,salt)
    for(const z of [57.97,59.95]) {
      if(i%3===0) box(x,y,z,.09,1,.09,iron)
      box(x,y+.93,z,.41,.19,.09,iron)
    }
  }
  box(-20.6,.17,57.85,7.36,.25,2.3,wood)
  box(-14.95,.17,55.55,1.71,.25,2.3,wood)
  for(const x of [-20.42,-18.3,-16.2,-14.96,-13.57]) for(const z of [57.88,59.8]) {
    box(x,-1.32,z,.3,2.24,.3,0x483a30)
    if(!far) box(x-.02,.92,z-.02,.34,.11,.34,cream)
  }
  if(far) return
  for(const x of [-14.95,-13.57]) {
    box(x,-1.26,55.59,.3,2.18,.3,wood)
    box(x-.02,.92,55.57,.34,.11,.34,cream)
  }
  for(let k=0;k<26;k++) box(-20.6+k*.28,.42,57.83,.266,.046,2.34,k%5===1?wood:plank)
  for(let k=0;k<8;k++) box(-14.95,.42,55.57+k*.28,1.71,.046,.265,plank)
  for(const x of [-17.79,-17.2]) box(x,-.98,60.17,.083,1.86,.11,slate)
  for(let k=0;k<5;k++) box(-17.74,-.55+.31*k,60.2,.54,.065,.09,iron)
  for(let j=0;j<5;j++) box(-34,3.12-(j+1)*.188,64.46+j*.42,2.6,.188*(j+1),.42,salt)
  // Small windbreak around the keeper's vegetable plot.
  for(let k=0;k<18;k++) {
    const z=63.05+k*.33
    box(-28.5,z<64.45?3.12:2.18,z,.13,.94,.18,cream)
  }
  box(-28.55,2.84,64.46,.13,.11,4.51,cream)
  box(-28.55,3.76,62.94,.13,.11,1.52,cream)
  for(let k=0;k<7;k++) {
    const a=65.27+k*.49
    box(-29.2,2.18,a,.55,.49,.5,leaves[k%5])
    box(-29.1,2.67,a,.25,.19,.25,k%2?ochre:0xc57662)
  }
}

// A moored day boat in the sheltered channel north of the lighthouse.
// The sail is furled along the boom to keep the waterline in view.
function boat(box,far) {
  const x=-22.5,z=43.2
  for(let k=0;k<3;k++) {
    const w=2.24-.58*k
    const d=k===0?5.6:.57
    box(x-w/2,-.99,z-2.8-.57*k,w,.87,d,0x244456)
    box(x-w/2,-.12,z-2.8-.57*k,w,.16,d,cream)
  }
  box(x-.83,.04,z-2,1.66,.67,2.32,cream)
  box(x-.07,.63,z-1.11,.14,6.9,.14,iron)
  box(x-.13,1.38,z-1.11,.26,.23,3.55,cream)
  if(far) return
  for(const a of [-1.76,-.8]) box(x+.83,.24,z+a,.04,.32,.62,glass)
  box(x-.92,.71,z-2.09,1.84,.13,2.5,wood)
  box(x-.12,1.26,z-1.11,.24,.13,3.62,wood)
  box(x-.05,7.06,z-1.11,.09,.41,1.22,red)
  for(let k=0;k<4;k++) box(x-.18,1.32,z-.86+k*.81,.36,.33,.15,slate)
  for(const a of [1.73,2.52]) box(x+1.08,-.03,z+a,.06,.55,.054,iron)
  box(x+1.08,.46,z+1.73,.06,.08,1.1,iron)
  box(x+2.7,-.85,z-4.11,.47,.69,.47,red)
  box(x+2.78,-.16,z-4.03,.31,.16,.31,cream)
}

export function island(box,far,i) {
  skerry(box,far,i)
  if(i===3) {
    lighthouse(box,far)
    cottage(box,far)
    landing(box,far)
    boat(box,far)
  }
}
