// The east side of the sound is viewed mainly from the west. Facades,
// painted names and the working sides of the ships face decreasing X.
const ink=0x203040, tar=0x252a2d, iron=0x424c53, steel=0x79878a, tin=0xb7bfbb
const snow=0xebe8d3, cream=0xd4c59f, brick=0xa8583c, rust=0x823b2f, red=0xb43529
const gold=0xef9f21, amber=0xffc15e, teal=0x267677, pine=0x1d5158, blue=0x356387
const glass=0x40616b, sky=0x82a1a0, wood=0x915c35, rock=0x716f68

// Stair-stepped ropes, diagonal braces and lattice members.
function span(box,x,y,z,X,Y,Z,r,n,c) {
  const a=(X-x)/n,b=(Y-y)/n,d=(Z-z)/n
  const w=Math.abs(a)+r,h=Math.abs(b)+r,l=Math.abs(d)+r
  for (let i=0;i<n;i++) {
    const t=i+.5
    box(x+a*t-w/2,y+b*t-h/2,z+d*t-l/2,w,h,l,c)
  }
}

function beacon(box,x,y,z,r,c) {
  box(x-r*.6,y,z-r*.6,r*1.2,r*.46,r*1.2,iron)
  box(x-r*.5,y+r*.46,z-r*.5,r,r,r,c,1.45)
}

function apron(box,far,x,z,w,d) {
  box(x,-1.2,z,w,1.37,d,0x64666a)
  box(x-.12,.17,z,w+.12,.33,d,0xaba591)
  box(x-.18,-.46,z,.18,.28,d,0x405554)
  for(let i=2;i<d-1;i+=5) {
    box(x-.3,-.74,z+i,.42,1.16,.58,tar)
    if(far) continue
    box(x-.34,-.53,z+i+.05,.05,.8,.48,iron)
    for (const y of [-.24,.12]) box(x-.36,y,z+i+.16,.03,.09,.26,steel)
    box(x+.46,.5,z+i,.45,.44,.49,iron)
    box(x+.33,.94,z+i-.14,.71,.18,.77,gold)
    for(let k=0;k<4;k++) box(x+.12,.5,z+i-1.6+k*1.16,.15,.025,.75,gold)
  }
}

// Octagonal cross sections for painted steel tanks, funnels and lanterns.
function drum(box,far,x,y,z,r,h,c) {
  const steps=far?2:3
  const half=.44*r
  box(x-r,y,z-half,2*r,h,2*half,c)
  for (let i=0;i<steps;i++) {
    const w=r-(r-half)*(i+1)/steps
    const d=(r-half)/steps
    for (const a of [-half-(i+1)*d,half+i*d]) box(x-w,y,z+a,2*w,h,d,c)
  }
}

function railing(box,x,y,z,d,c) {
  box(x,y+.86,z,.085,.09,d,c)
  box(x,y+.43,z,.065,.07,d,c)
  const n=Math.ceil(d/1.6)
  for (let i=0;i<=n;i++) box(x,y,z+(d-.08)*i/n,.08,.86,.08,c)
}

function panes(box,far,x,y,z,d,h,n,seed) {
  box(x-.12,y,z,.14,h,d,ink)
  if (far) {
    box(x-.15,y+.12,z+.14,.04,h-.24,d-.28,seed%3===0?amber:glass,seed%3===0 ? .34 : 0)
    return
  }
  for(let i=0;i<n;i++) {
    const warm=(i*47+seed*3)%11<4
    const a=z+.08+d*i/n
    box(x-.16,y+.11,a,.05,h-.23,d/n-.16,warm?amber:i%3===0?sky:glass,warm ? .52 : 0)
    box(x-.17,y+h*.68,a,.03,.056,d/n-.16,warm?wood:iron)
  }
  box(x-.26,y-.1,z-.15,.27,.12,d+.3,tin)
}

const letters={
  I:[7,2,2,2,7], C:[7,4,4,4,7], E:[7,4,6,4,7], R:[6,5,6,5,5],
  O:[7,5,5,5,7], N:[5,7,7,7,5], 0:[7,5,5,5,7], 4:[5,5,7,1,1],
}
function enamel(box,x,y,z,text,s) {
  const d=(text.length*4+1)*s
  box(x-.23,y,z,.24,7*s,d,ink)
  for (let i=0;i<text.length;i++) {
    const glyph=letters[text[i]]
    for (let row=0;row<5;row++) for (let col=0;col<3;col++) {
      if(glyph[row] & (4>>col)) box(x-.28,y+(5-row)*s,z+(1+4*i+col)*s,.065,s,s,snow,.13)
    }
  }
}

function shed(box,far,x,z,w,d,h,c,door,seed) {
  box(x,.5,z,w,h,d,c)
  box(x-.11,.5,z-.11,w+.22,.54,d+.22,rock)
  const eave=h+.5, rise=d*.235, layers=far?8:14
  for(let i=0;i<layers;i++) {
    const depth=d*(1-i/layers)
    const y=eave+i*rise/layers
    const side=z+i*d/(2*layers)
    box(x,y,side,w,rise/layers,depth,c)
    for(const a of [side-.44,side+depth-d/(2*layers)]) {
      box(x-.44,y,a,w+.88,rise/layers+.13,d/(2*layers)+.44,iron)
      if(!far) box(x-.52,y,a,.11,rise/layers+.14,d/(2*layers)+.44,snow)
    }
  }
  const mid=z+d*.5
  const opening=d*.41
  box(x-.16,.5,mid-opening/2,.17,h*.66,opening,door)
  box(x-.33,.5+h*.66,mid-opening/2-.35,.34,.23,opening+.7,ink)
  panes(box,far,x,h*.77,mid-d*.35,d*.7,h*.17,7,seed)
  for (const side of [z,z+d-.31]) box(x-.16,1.04,side,.18,h-.54,.31,cream)
  box(x-.28,eave-.27,z-.42,.32,.27,d+.84,snow)
  box(x+w*.72,eave+rise-.3,mid-.38,1.08,1.62,.76,steel)
  if (far) {
    box(x-.21,h*.42,mid-opening*.43,.06,h*.13,opening*.85,sky)
    return
  }
  for (const sign of [-1,1]) {
    const face=sign<0?z-.105:z+d
    for (let j=0;j<w-1;j+=3) {
      box(x+j,1,face,.18,h-.52,.14,cream)
      const lit=(j+seed)%7<2
      box(x+j+.38,h*.46,face,Math.min(2.2,w-j-.4),h*.35,.105,lit?amber:glass,lit ? .35 : 0)
    }
    const a=mid+sign*opening/2
    box(x-.2,.5,a-.09,.21,h*.66,.18,tin)
    box(x-.32,.5,a-.14,.31,.89,.28,gold)
    box(x-.2,1.8,mid+sign*.19,.07,.45,.08,tar)
    const gutter=sign<0?z-.21:z+d
    box(x+.62,.5,gutter,.2,h,.21,steel)
    box(x-.4,eave-.11,gutter,w+.8,.22,.21,steel)
  }
  for (let i=1;i<14;i++) box(x-.18,.5,mid-opening/2+opening*i/14,.03,h*.66,.045,iron)
  for (let k=0;k<4;k++) {
    const a=mid-opening*.43+k*opening*.225
    box(x-.21,h*.42,a,.04,h*.13,opening*.18,sky)
  }
  for(let j=1;j<w;j+=2.6) for(let k=0;k<14;k++) {
    const at=z+k*d/28
    for (const a of [at-.38,2*mid-at-d/28]) box(x+j,eave+(k+1)*rise/14+.13,a,.076,.05,d/28+.38,steel)
  }
  box(x-.75,.5+h*.66,mid-.6,.45,.16,1.2,amber,.85)
}

// The grain terminal sits behind the cold stores. Striped bands carry
// through the low-detail silhouette of the three bins.
function grain(box,far) {
  apron(box,far,275,-54,42,32)
  for (let k=0;k<3;k++) {
    const z=-48+k*9, h=k===1?17:15
    drum(box,far,284,.5,z,4.2,h,0xc3b9a2)
    drum(box,far,284,h+.5,z,4.27,1.1,pine)
    for(let j=0;j<3;j++) drum(box,far,284,h+1.6+j*.56,z,4-j*1.25,.56,steel)
    box(283.35,h+3.28,z-.72,1.3,18.05-h,1.44,iron)
    if(far) continue
    for (let y=2;y<h;y+=2) drum(box,far,284,y,z,4.225,.082,steel)
    for(const side of [-.46,.46]) box(279.53,.5,z+side,.12,h+1.06,.09,iron)
    for(let y=.8;y<h+1.6;y+=.42) box(279.53,y,z-.46,.1,.07,.92,iron)
    box(279.62,h-2,z-.16,.18,2.52,.32,iron)
  }
  box(282.64,21.32,-49,2.72,1.03,23,gold)
  if(!far) for(const x of [282.64,285.28]) railing(box,x,22.35,-49,23,iron)
  box(282.6,22.35,-49.1,2.8,.22,23.2,iron)
  box(281,.5,-28,6,24,5.3,brick)
  box(280.7,24.5,-28.3,6.6,.47,5.9,iron)
  beacon(box,281.4,24.97,-27.5,.4,0xff4826)
  for(let j=0;j<5;j++) panes(box,far,281,3+j*4.44,-27.55,4,1.4,4,j)
  shed(box,far,295,-51,18,18,9,rust,pine,3)
}

// Blue-grey corrugations and separate lock bars keep stacked units
// readable as cargo rather than one faceted block.
const paint=[red,teal,0xca7631,blue,0x9b4431,0x46716a,0xd3c198,0x385578]
function cargo(box,far,x,y,z,seed) {
  const c=paint[seed%paint.length]
  box(x,y,z,2.48,2.49,6.05,c)
  if(far) return
  for(let i=0;i<13;i++) box(x-.043,y+.09,z+.18+i*.46,.05,2.31,.074,c)
  for(const a of [y,y+2.42]) box(x-.057,a,z,.06,.07,6.05,iron)
  for(const a of [z-.04,z+6.05]) {
    for(const k of [.28,.96,1.46,2.16]) box(x+k,y+.14,a,.05,2.22,.04,tin)
    box(x+1.22,y,a,.054,2.49,.04,iron)
  }
  box(x-.1,y+1.51,z+.31,.06,.57,1.57,snow)
  box(x-.11,y+1.62,z+.41,.015,.35,1.26,c)
}

function ice(box,far) {
  apron(box,far,262,-20,43,34)
  shed(box,far,268,-19,20,14,7.3,red,teal,8)
  shed(box,far,270,-3,21,15,9.3,pine,red,1)
  if(!far) {
    enamel(box,268,7.98,-13.56,'ICE',.24)
    enamel(box,270,9.89,3.54,'04',.22)
  }
  for(let i=0;i<4;i++) cargo(box,far,294,.5,-17+6.44*i,i+1)
  for(let j=0;j<2;j++) {
    const z=1+j*8
    box(264.5,.5,z,.2,6,.2,iron)
    box(263.05,6.5,z,1.65,.18,.2,iron)
    box(263.04,6.32,z-.06,.72,.18,.32,amber,.78)
  }
}

function lightHouse(box,far) {
  apron(box,far,259,25,34,11)
  apron(box,far,293,18,16,27)
  const x=265,z=30
  drum(box,far,x,.5,z,3.24,1.5,rock)
  for(let k=0;k<4;k++) drum(box,far,x,2+k*3,z,2.64-.24*k,3,k===1||k===3?red:snow)
  drum(box,far,x,14,z,2.56,.54,iron)
  drum(box,far,x,14.54,z,1.46,2.14,ink)
  drum(box,far,x,14.85,z,1.51,1.53,0xffde90)
  box(x-1.56,15.2,z-.64,.06,.9,1.28,0xfff8d7,1.55)
  drum(box,far,x,16.68,z,1.8,.35,pine)
  drum(box,far,x,17.03,z,1.31,.5,teal)
  drum(box,far,x,17.53,z,.78,.45,pine)
  box(x-.12,17.98,z-.12,.24,1.27,.24,iron)
  beacon(box,x,19.25,z,.25,0xff4224)
  box(x-2.85,2,z-.59,.33,2.2,1.18,teal)
  if (!far) {
    for(const s of [-1,1]) {
      railing(box,x+2.36*s,14.54,z-1.15,2.3,tin)
      box(x-1.56,14.74,z+.6*s,.12,1.82,.095,ink)
    }
    for(let k=1;k<4;k++) box(x-2.72+.24*k,k*3+2.5,z-.23,.16,1.22,.46,glass)
  }
  shed(box,far,295,21,11,11,5.5,red,wood,3)
  for(let i=0;i<4;i++) {
    const px=274+4*i
    box(px,.5,34,.24,1.62,.24,steel)
    box(px-.02,2.12,33.98,.28,.24,.28,amber,.62)
    if(i<3) box(px,1.38,34.06,4,.09,.12,iron)
  }
}

// A small coastal freighter with a stepped stern, raised bow and bridge.
// The hull broadens at each waterline and the last bays taper to the stem.
function freighter(box,far) {
  const x=264.5
  const lines=[[-1.2,.96,4.87,rust],[-.24,.32,5.23,red],[.08,2.52,5.5,ink],[2.6,.24,5.58,cream]]
  for (const [y,h,r,c] of lines) {
    const n=far?7:11
    box(x-r,y,56,2*r,h,36,c)
    for(let i=0;i<n;i++) {
      const bow=r*(1-.91*((i+1)/n)**1.56)
      const stern=r*(1-.37*((i+1)/n)**2)
      box(x-bow,y,92+10*i/n,2*bow,h,10/n,c)
      box(x-stern,y,56-3*(i+1)/n,2*stern,h,3/n,c)
    }
  }
  box(x-4.9,2.84,55.3,9.8,.22,37.4,steel)
  box(x-4.06,3.06,55.6,8.12,6.17,8.25,snow)
  box(x-5.06,9.23,58.4,10.12,.28,5.96,iron)
  box(x-4.64,9.51,58.76,9.28,1.96,5.24,snow)
  box(x-4.9,11.47,58.53,9.8,.26,5.72,iron)
  for(const s of [-1,1]) {
    const side=s<0?x-4.72:x+4.64
    box(side,10.22,59,.08,.92,4.76,glass)
    box(x+(s<0?-5.1:4.05),6.6,56.6,1.05,1.18,3.08,0xeb6821)
    if(!far) {
      for(let j=0;j<5;j++) box(side-.012,10.22,59.86+j*.89,.11,.92,.09,snow)
      for(let j=0;j<12;j++) {
        const a=x+(s<0?-5.69:5.5)
        box(a,1.58,57+j*3.06,.19,.64,.59,tar)
        box(a,2.2,57.16+j*3.06,.17,.4,.055,iron)
      }
      railing(box,x+5.23*s,2.84,56,36,cream)
    }
  }
  box(x-4.43,10.22,64,8.86,.92,.06,glass)
  for(let i=0;i<2;i++) panes(box,far,x-4.06,4.24+i*2.52,60.1,3.33,.75,4,i)
  box(x-1.6,9.23,55.95,3.2,3.28,1.89,red)
  box(x-1.7,12.51,55.85,3.4,.74,2.09,tar)
  box(x-.17,11.73,61.1,.34,4.46,.34,cream)
  box(x-1.81,14.55,61.12,3.62,.21,.23,cream)
  beacon(box,x,16.19,61.27,.26,amber)
  for(let row=0;row<4;row++) for(let bay=0;bay<5;bay++) {
    const stack=[2,2,3,2,1][bay]+((row===1 || row===2)&&bay!==2?1:0)
    if(bay===4 && (row===0 || row===3)) continue
    for(let i=0;i<stack;i++) cargo(box,far,x-5.07+row*2.55,3.06+i*2.49,65+bay*6.28,3*row+bay+3*i)
  }
  for(const s of [-1,1]) {
    box(x+(s<0?-1.51:.92),2.84,97.68,.59,.65,.76,iron)
    beacon(box,x+4.66*s,9.51,63.95,.27,s<0?0xff3420:0x42d580)
  }
  box(x-.1,2.84,100.5,.2,3.6,.2,cream)
  beacon(box,x,6.44,100.6,.24,snow)
  if(!far) {
    for(const s of [-1,1]) {
      span(box,x,16,61.3,x+4*s,11.75,62,.046,21,tin)
      span(box,x,6.2,100.6,x+2*s,2.85,98,.044,16,iron)
    }
    for (let j=0;j<3;j++) box(x-5.61,.64+j*.36,58+j*.32,.12,.19,2.35,tin)
  }
}

function gantry(box,far) {
  apron(box,far,272,49,39,53)
  for(const x of [274,291]) {
    box(x,.5,50,.44,.17,51,iron)
    for(const z of [69,79]) {
      box(x-.83,.67,z-1.99,2.1,1.3,4,iron)
      box(x-.68,1.97,z-.77,1.8,14.56,1.54,gold)
      if(!far) {
        for(let i=0;i<6;i++) box(x-.71,2.36+i*.53,z-.79,1.86,.27,1.58,tar)
        for(let i=0;i<6;i++) box(x-.86,.68,z-1.88+i*.64,.09,.63,.53,tar)
        for(const a of [-.49,.49]) box(x-.76,5.45,z+a,.08,10.92,.09,cream)
      }
    }
    box(x-.93,16.53,67.55,2.34,1.15,12.9,gold)
    for(const z of [69,79]) span(box,x+.22,10,z,x+.22,16.48,74,.52,far?10:23,gold)
  }
  for (const z of [72.05,75.03]) {
    box(258,17.68,z,41.8,1.67,.88,gold)
    box(258,17.47,z,41.8,.21,1.03,iron)
    box(274,19.35,z,1.07,9.7,.88,gold)
    span(box,275,28.75,z+.42,282.7,19.35,z+.42,.41,far?20:43,gold)
    for(const x of [258.5,266.4,296]) {
      span(box,274.5,28.71,z+.42,x,19.36,z+.42,.12,far?35:71,iron)
    }
    if(!far) {
      for(let i=0;i<23;i++) box(258.11+1.79*i,17.84,z-.045,.12,1.39,.97,0xcd681d)
      for(let i=0;i<4;i++) box(258.18+i*.56,17.94,z-.07,.32,1.15,1.02,snow)
    }
  }
  box(273.9,29.05,71.9,1.3,.48,4.26,gold)
  beacon(box,274.5,29.53,72.52,.41,0xff361b)
  box(293.81,19.35,70,5.17,3.72,8,teal)
  box(293.52,23.07,69.77,5.73,.27,8.48,steel)
  panes(box,far,293.81,20.56,70.42,7.16,1.84,6,6)
  box(265.2,16.44,71.91,4.14,1.03,4.26,iron)
  box(267.05,14.19,75.45,1.79,2.28,2.12,gold)
  box(266.94,14.9,75.58,.12,1.29,1.85,glass)
  for(const x of [265.5,266.96]) for(const z of [72.4,75.56]) box(x,12.41,z,.074,4.1,.074,tar)
  box(265.19,11.94,72,2.13,.53,4.1,gold)
  for (let k=0;k<8;k++) for(let i=0;i<1+k%3;i++) {
    cargo(box,far,300,.5+2.49*i,50+6.32*k,i+3*k+6)
    if(k%2===0) cargo(box,far,282,.5+2.49*i,50+6.32*k,i+k)
  }
  if (!far) {
    for(let i=0;i<51;i++) box(273.2,2.17+i*.28,78.73,.18,.065,.58,steel)
    for(let i=0;i<7;i++) {
      const z=53+i*7
      box(272.8,.5,z,.24,1.14,.24,gold)
      box(272.8,1.23,z,.24,.21,.24,iron)
    }
  }
}

function ironworks(box,far) {
  apron(box,far,265,112,48,34)
  const x=271,z=114
  box(x,.5,z,28,8.7,30,brick)
  box(x-.14,.5,z-.11,28.28,1.41,30.22,rust)
  for (let k=0;k<4;k++) {
    const a=z+7.5*k
    const n=far?7:12
    for(let j=0;j<n;j++) {
      const h=3.12*(j+1)/n
      box(x,9.2,a+j*7.5/n,28,h,7.5/n,brick)
      box(x-.29,9.2+h,a+j*7.5/n-.1,28.58,.32,7.5/n+.12,iron)
    }
    box(x-.11,1.91,a+.14,.12,7.3,.49,rust)
    panes(box,far,x,5.12,a+.94,5.95,2.78,5,k+1)
    if(k===1 || k===3) box(x-.16,.5,a+1.65,.17,3.86,4,pine)
    if(far) box(x+.6,10.42,a+7.5,26.5,1.73,.08,sky)
    else {
      for (let j=0;j<12;j++) box(x+.6+j*2.23,10.42,a+7.5,1.96,1.73,.08,sky)
      for (let j=0;j<9;j++) box(x-.33,1.11+j*.88,a+.19,.24,.11,.39,0xbd744b)
      box(x-.66,4.31,a+1.32,.68,.21,4.72,tin)
    }
  }
  if(!far) enamel(box,x,8,120,'IRON',.28)
  for (let i=0;i<2;i++) {
    const h=i?23:31,a=118+i*15
    drum(box,far,305,.5,a,3,4,rust)
    for(let j=0;j<6;j++) {
      drum(box,far,305,4.5+j*h/6,a,2.29-j*.18,h/6,j===3||j===5?snow:brick)
      if(!far) drum(box,far,305,4.5+j*h/6,a,2.38-j*.18,.21,iron)
    }
    drum(box,far,305,h+4.5,a,1.62,.52,tar)
    beacon(box,303.78,h+5.02,a,.38,0xff4930)
    box(299,2.54,a-.84,3.62,1.72,1.68,steel)
  }
}

function boatHouses(box,far) {
  apron(box,far,280,149,39,33)
  for(const [k,c] of [blue,red,0xcca15a].entries()) {
    const z=150+k*10.48,x=282+[1.6,0,2.1][k]
    shed(box,far,x,z,15.15,9.6,5+k*.58,c,k===0?cream:pine,k)
    if(!far) {
      for (let i=0;i<2;i++) {
        const a=z+1.03+i*7.54
        box(x-.46,1.56,a-.17,.46,1.68,.22,iron)
        box(x-.57,2,a-.46,.36,.78,.85,0xf2682d)
        box(x-.6,2.23,a-.26,.04,.32,.45,snow)
      }
    }
  }
  box(271,.06,159,9,.44,2.37,wood)
  for (let i=0;i<4;i++) for (const z of [159,161]) {
    const x=271+i*2.7
    box(x,-1.2,z,.33,2.5,.37,0x574439)
    box(x,1.3,z,.33,.2,.37,snow)
  }
  shed(box,far,302,156,15,19,10,0xa14832,blue,2)
}

function skerry(box,far) {
  for(let i=0;i<5;i++) {
    const z=184.5+i*4.85,x=289+Math.cos(i*1.41)*3.2
    const h=1+Math.sin(i*.68)*1.3
    box(x,-1.2,z,19,h+1.2,5.72,rock)
    box(x+1.24,h,z+.19,17.4,.32,5.4,0x6e773c)
    if(!far) for(let j=0;j<10;j++) {
      const s=.45+(j%4)*.26
      box(x-s,-1.2,z+j*.51,s+.3,1.13+(j%5)*.23,.8,j%2?steel:rock)
    }
    for(let j=0;j<3;j++) {
      const a=x+4+j*5.2,b=z+2+(i*3+j)%3*.59
      const top=5+((i*73+j*41)%8), n=far?3:8
      box(a-.22,h,b-.22,.44,top*.93,.44,wood)
      for(let k=0;k<n;k++) {
        const r=(.35+top*.12)*(1-.84*k/n)
        const y=h+top*(.2+.8*k/n)
        const c=[0x24493e,0x2d5947,0x376b4a][(j+2*i)%3]
        box(a-r,y,b-r*.61,2*r,.8*top/n,1.22*r,c)
        if(!far) box(a-r*.61,y-.02,b-r,1.22*r,.8*top/n,2*r,c)
      }
    }
  }
  box(281,-1.2,199,3,1.92,3,rock)
  box(282.15,.72,200.15,.7,5,.7,red)
  box(282.11,4.14,200.11,.78,.92,.78,snow)
  box(281.6,5.72,199.6,1.8,.26,1.8,iron)
  beacon(box,282.5,5.98,200.5,.68,0xff4636)
}

function buoy(box,far,x,z,c) {
  drum(box,far,x,-1.19,z,.68,.78,c)
  drum(box,far,x,-.41,z,.53,.27,tar)
  box(x-.18,-.14,z-.18,.36,1.27,.36,c)
  box(x-.25,.37,z-.25,.5,.23,.5,snow)
  beacon(box,x,1.13,z,.27,c)
}

// The little seiner lies in the inlet itself, between the two quays.
function seiner(box,far) {
  buoy(box,far,219.5,79.7,0xff4a2d)
  buoy(box,far,238,103.6,0x21c989)
  const x=228
  for (const [y,h,r,c] of [[-1.2,.72,1.77,rust],[-.48,.21,1.95,snow],
    [-.27,1.08,2.1,teal],[.81,.16,2.21,cream],[.97,.11,2.24,tar]]) {
    const n=far?6:9
    box(x-r,y,86,2*r,h,8.35,c)
    for (let i=0;i<n;i++) {
      const a=r*(1-.89*((i+1)/n)**1.48)
      const b=r*(1-.18*((i+1)/n)**2)
      box(x-a,y,94.35+2.9*i/n,2*a,h,2.9/n,c)
      box(x-b,y,86-1.3*(i+1)/n,2*b,h,1.3/n,c)
    }
  }
  box(x-1.89,1.08,85.8,3.78,.09,8.82,wood)
  box(x-1.47,1.17,89.43,2.94,1.36,3.86,snow)
  box(x-1.26,2.53,89.94,2.52,1.25,3.35,cream)
  box(x-1.52,3.78,89.66,3.04,.17,3.94,red)
  box(x-1.16,2.82,93.29,2.32,.81,.07,glass)
  for(const s of [-1,1]) {
    const a=s<0?x-1.34:x+1.26
    for(let i=0;i<3;i++) box(a,2.84,90.13+i*1.03,.08,.77,.91,i===1?amber:glass,i===1 ? .44 : 0)
    box(x+1.4*s-.07,1.17,86.84,.14,3.43,.2,red)
    beacon(box,x+1.22*s,3.95,93.24,.15,s<0?0xff4227:0x50e28b)
    if (far) continue
    railing(box,x+1.9*s,1.08,85.85,8.52,tin)
    for (let i=0;i<5;i++) {
      const at=s<0?x-2.37:x+2.13,z=86.37+1.8*i
      box(at+.08,.51,z+.18,.08,.57,.05,wood)
      box(at,.04,z,.24,.68,.4,i%2?iron:tar)
      box(at-.01,.25,z+.1,.26,.23,.2,steel)
    }
    span(box,x+s*1.4,4.57,86.9,x+s*1.4,1.19,85.84,.08,15,iron)
    span(box,x,7.44,91.4,x+s*1.81,1.69,94.15,.032,53,tin)
    for(let j=0;j<2;j++) {
      box(x+1.46*s-.06,1.74,89.94+j*1.47,.12,.43,.48,iron)
      box(x+1.48*s-.065,1.81,90.01+j*1.47,.13,.29,.34,sky)
    }
  }
  box(x-1.58,4.6,86.8,3.16,.22,.28,red)
  box(x-.12,3.95,91.31,.24,3.67,.24,snow)
  box(x-1.32,6.36,91.32,2.64,.12,.2,snow)
  box(x-.56,5.38,91.1,1.12,.28,.61,tin)
  beacon(box,x,7.62,91.43,.16,amber)
  box(x-.88,3.95,90,.48,1.34,.51,iron)
  box(x-.91,5.29,89.97,.54,.27,.57,tar)
  if (far) return
  // Net drums, floats, stacked fish tubs and the small radio pennant.
  box(x-1.1,1.17,86.6,2.2,.48,.93,iron)
  box(x-.87,1.65,86.56,1.74,.94,1.04,0x42665e)
  for(let i=0;i<9;i++) {
    box(x-.81+.19*i,1.62,86.51,.067,1.04,1.16,0x72927a)
    box(x-.84+.19*i,2.61,86.51,.15,.13,.18,i%2?gold:0xe75e26)
  }
  for(const a of [-1.04,.87]) box(x+a,1.52,86.43,.17,1.31,1.33,steel)
  for(let i=0;i<3;i++) for(let j=0;j<=i;j++) {
    const a=x-1.21+i*.84,y=1.17+.28*j
    box(a,y,88.39,.77,.23,.65,j%2?gold:blue)
    box(a-.03,y+.23,88.36,.83,.05,.71,tin)
  }
  box(x-.04,6.82,91.55,.08,.43,.76,red)
  box(x-.04,6.82,92.31,.08,.27,.36,red)
  box(x-.06,6.98,91.55,.12,.09,.75,cream)
  span(box,x,7.54,91.43,x,4.81,86.89,.038,39,tar)
}

export function outerPort(sector) {
  sector('east-grain',grain)
  sector('east-ice',ice)
  sector('east-lantern',lightHouse)
  sector('east-freighter',freighter)
  sector('east-gantry',gantry)
  sector('east-ironworks',ironworks)
  sector('east-boathouses',boatHouses)
  sector('east-skerry',skerry)
  sector('east-seiner',seiner)
}
