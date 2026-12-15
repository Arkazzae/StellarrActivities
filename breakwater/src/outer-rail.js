// The south line crosses eight 35 m bays. Both levels of detail share
// rail height, bridge bearings and coastline so adjacent spans always meet.
const salt=0xeee7d1, stone=0x9c9180, granite=0x797771, shale=0x555859
const teal=0x25565b, steel=0x486367, tin=0x999f9a, iron=0x38464c, coal=0x20292e
const pane=0x334955, blue=0x497789, brick=0xa75238, red=0xb43e2d, ochre=0xd79842
const wood=0x724d35, amber=0xffc674
const cream=0xd6c6a6, rustPipe=0x985230, inkBand=0x293d4b, glass=0x486775, skyGlass=0x729299
const track=176.65

// Twin masonry cutwaters, an iron bearing shoe and a fan of corbels.
// The low bands show the darker tidal zone below the coping stones.
function pier(box,far,x,k) {
  const z=track
  box(x-3.1,-1.45,z-4.05,6.2,2.38,8.1,shale)
  box(x-2.61,-1.45,z-4.68,5.22,2.38,9.36,shale)
  box(x-2.85,.93,z-4.27,5.7,.49,8.54,granite)
  box(x-2.07,1.42,z-3.13,4.14,5.48,6.26,stone)
  box(x-1.42,1.42,z-3.55,2.84,5.48,7.1,granite)
  const n=far?4:8
  for(let j=0;j<n;j++) {
    const spread=2.08+4.18*((j+1)/n)**1.85
    box(x-spread,6.9+j*3.48/n,z-3.19,2*spread,3.48/n,6.38,stone)
  }
  box(x-6.46,10.38,z-3.47,12.92,.43,6.94,granite)
  for(const a of [-2.46,2.46]) box(x-5.73,10.81,z+a-.4,11.46,.44,.8,iron)
  if (k===3 || k===4) {
    // Paired harbour lights mark the free span under the arch.
    const c=k===3?0xff4728:0x50e88f
    box(x-.55,4.7,z-3.87,1.1,1.2,.36,coal)
    box(x-.34,4.93,z-3.96,.68,.71,.12,c,1.4)
  }
  if(k===2 || k===5 || k===6) {
    // Landing for a small inspection launch, secured to the upstream face.
    box(x-2.38,.46,z-6.46,4.76,.31,1.8,wood)
    for(const a of [-2.12,2.12]) {
      box(x+a-.12,-1.34,z-6.37,.24,2.61,.24,wood)
      box(x+a-.12,1.27,z-6.37,.24,.14,.24,salt)
      box(x+a*.35-.065,.73,z-4.9,.13,6.42,.13,tin)
      box(x+a*.35-.065,6.95,z-4.9,.13,.2,1.92,tin)
    }
    if(!far) {
      for(let j=0;j<14;j++) box(x-.73,1.02+j*.427,z-4.93,1.46,.08,.08,steel)
      for(let j=0;j<15;j++) box(x-2.34+.315*j,.77,z-6.46,.27,.045,1.79,0x966944)
      box(x+1.05,.815,z-5.67,.75,.22,.52,red)
      box(x+1.27,.815,z-5.69,.2,.23,.55,salt)
    }
  }
  if(far) return
  box(x-2.31,6.68,z-3.62,4.62,.22,7.24,granite)
  for(let j=0;j<7;j++) {
    box(x-1.44,1.5+j*.75,z-3.57,2.88,.06,.08,shale)
    for(const s of [-1,1]) box(x+s*1.65-.29,1.5+j*.75,z-3.19,.58,.54,.08,granite)
  }
  for(const s of [-1,1]) {
    const a=x+s*2.39
    box(a-.25,-1.33,z-4.98,.5,3.58,.51,wood)
    box(a-.28,2.25,z-5.01,.56,.14,.57,tin)
    for(const y of [.15,1.67]) box(a-.29,y,z-5.02,.58,.18,.59,coal)
    for (let j=0;j<4;j++) box(x+s*1.05-.052,1.42+j*1.3,z-3.62,.104,1.29,.08,0x897864)
  }
}

// A tied arch keeps the navigation channel clear. The two ribs fasten to
// the deck at the same four points even when one side is seen from above.
function crossing(box,far,x) {
  const rise=t=>9.3*(1-(2*t-1)**2)
  const n=far?26:58
  for (const z of [173.2,179.58]) {
    box(x,12.34,z,35,.79,.52,teal)
    for (let j=0;j<n;j++) {
      const a=rise(j/n), b=rise((j+1)/n)
      box(x+j*35/n,12.96+Math.min(a,b),z,35/n,.63+Math.abs(a-b),.52,teal)
    }
    for (let j=1;j<12;j++) {
      const at=x+j*35/12
      box(at-.092,13.13,z+.16,.184,rise(j/12),.2,iron)
      if(!far) {
        box(at-.25,12.59,z-.04,.5,.95,.6,steel)
        box(at-.24,12.98+rise(j/12),z-.04,.48,.42,.6,steel)
      }
    }
  }
  for(let j=3;j<=9;j++) box(x+j*35/12-.16,13.04+rise(j/12),173.72,.32,.27,5.86,steel)
  for (const z of [173.36,179.72]) box(x+17.33,22.89,z,.34,.31,.32,0xff4821,1.2)
}

function deck(box,far,x,i) {
  const z=track-3.25
  box(x,12.14,z,35,.51,6.5,granite)
  box(x,12.65,z+.26,35,.16,5.98,shale)
  for(const side of [0,1]) {
    const a=z+side*6.28
    box(x,11.25,z+.52+side*4.92,35,.89,.54,teal)
    box(x,11.25,z+.4+side*4.92,35,.16,.78,steel)
    box(x,12.22,a-.03,35,.22,.28,stone)
    box(x,12.81,track-.79+side*1.44,35,.17,.14,tin)
    box(x,13.58,a+.06,35,.09,.1,iron)
    for(let j=0;j<(far?7:17);j++) {
      const u=x+.35+j*35/(far?7:17)
      box(u,12.65,a+.06,.106,.93,.1,iron)
    }
  }
  for(let j=0;j<7;j++) {
    const a=x+j*5
    box(a,11.54,z+1.06,.31,.6,4.38,iron)
    if (!far) {
      box(a,11.58,z+.42,.18,.56,.12,steel)
      for (const y of [11.53,11.96]) box(a+.04,y,z+.38,.1,.1,.05,tin)
      // Alternating diagonal bracing is visible from below the near girder.
      for(let step=0;step<6;step++) {
        const d=j%2 ? step : 5-step
        box(a+step*.805,11.86,z+.95+d*.746,.97,.14,.88,steel)
      }
      box(a+.26,12.12,z-.095,1.54,.21,.122,0xb87341)
      for (let k=0;k<4;k++) box(a+k*1.25,12.81,z+1.98,.16,.04,2.54,wood)
    }
  }
  if(!far) {
    box(x,13.15,z+.08,35,.06,.064,iron)
    box(x,11.67,z+1.2,35,.25,.25,rustPipe)
    box(x,11.75,z+1.57,35,.17,.17,iron)
  }
  // Alternate station lights and block signals. The taller lamps are
  // on the back walkway, leaving the train silhouette clear.
  if(i===2 || i===6) {
    box(x+1.52,12.81,z+.47,.17,3.24,.17,tin)
    box(x+1.28,15.78,z+.21,.65,1.7,.48,coal)
    for(let j=0;j<2;j++) {
      const on=(i===6)===(j===0)
      box(x+1.43,16.08+j*.74,z+.16,.35,.34,.05,on?(j?0xfc3e31:0x6fff93):iron,on?1.1:0)
    }
  } else if(i!==3) {
    box(x+2,12.81,z+5.88,.18,5.42,.18,iron)
    box(x+2,18.23,z+4.12,.18,.19,1.94,iron)
    box(x+1.86,18,z+3.89,.46,.23,.95,amber,.92)
  }
  if(i>0) pier(box,far,x,i)
  if(i===3) crossing(box,far,x)
}

// Four 22 m regional coaches share gangways and a continuous waist stripe.
// Only the two end cars have a raked cab, marker lamps and a snowplough.
function coach(box,far,index) {
  const x=114.4+22*index, z=track-1.53
  const head=index===0,tail=index===3, cab=head||tail
  const a=x+(head?1.48:.16),w=cab?20.36:21.68
  const stripe=index===2?0xa13c30:red
  box(a,13.58,z+.08,w,.56,2.9,iron)
  box(a,14.14,z,w,2.59,3.06,stripe)
  box(a,14.79,z-.035,w,1.34,3.13,inkBand)
  box(a,14.48,z-.045,w,.19,3.15,salt)
  box(a,16.73,z+.05,w,.21,2.96,tin)
  box(a,16.94,z+.31,w,.14,2.44,steel)
  box(x+7.82,17.08,z+.63,5.98,.26,1.8,iron)
  box(x+7.28,13.3,z+.32,6.1,.55,2.42,shale)
  for (const t of [3.45,18.55]) {
    box(x+t-1.52,13.17,z+.24,3.04,.46,2.58,coal)
    for (const b of [-1.06,1.06]) {
      box(x+t+b-.41,12.98,z+.49,.82,.78,2.08,iron)
      if(!far) box(x+t+b-.23,13.17,z+.2,.46,.4,.32,shale)
    }
  }
  if(!tail) box(x+21.84,13.94,z+.34,.32,2.65,2.38,coal)
  for(let j=0;j<9;j++) {
    const u=x+4.18+j*1.57
    const light=((index*13+3*j)%7)<4
    box(u,14.95,z-.064,1.36,1.03,.074,light?amber:blue,light ? .48 : 0)
    if(!far) {
      box(u+.08,15.7,z-.09,1.21,.055,.04,iron)
      box(u+.68,14.95,z-.085,.05,1.03,.03,iron)
      if(light) box(u+.16,14.95,z-.1,.37,.31,.04,0x8d6643)
    }
  }
  for(const t of [2.26,18.2]) {
    box(x+t,14.14,z-.066,1.5,2.39,.073,ochre)
    for (const j of [0,1]) box(x+t+.13+j*.69,15,z-.088,.55,1,.04,pane)
    if(!far) {
      box(x+t+.72,14.14,z-.104,.06,2.39,.054,iron)
      box(x+t,14.05,z-.18,1.5,.1,.36,tin)
    }
  }
  if (!far) {
    for(let i=0;i<5;i++) {
      box(x+8.52+i*.91,13.43,z+.29,.66,.23,.08,coal)
      box(x+8.03+i*1.23,17.34,z+.71,.72,.07,1.64,tin)
    }
    // A little cream chevron and a lit destination board at each vestibule.
    for(const j of [0,1,2]) box(x+5.23+j*.17,14.18+j*.08,z-.06,.22,.094,.1,salt)
    box(x+2.32,16.54,z-.08,1.37,.19,.15,coal)
    box(x+2.45,16.61,z-.11,.8,.065,.04,amber,.68)
  }
  if(!cab) return
  const end=(p,y,s,w,h,d,c,glow=0)=>box(head?x+p:x+22-p-w,y,z+s,w,h,d,c,glow)
  end(.16,13.43,.34,1.32,.68,2.38,coal)
  end(.04,14.11,.12,1.44,.81,2.82,red)
  end(.26,14.92,.04,1.22,.69,2.98,salt)
  end(.56,15.61,.12,.92,.78,2.82,inkBand)
  end(.93,16.39,.15,.55,.44,2.76,red)
  end(1.13,16.83,.24,.35,.16,2.58,tin)
  end(.89,15.1,.005,1.02,1.01,.16,glass)
  for(const s of [.35,2.44]) end(.005,14.43,s,.105,.24,.26,head?salt:0xff361b,1.27)
}

const greens=[0x235444,0x3c654b,0x4c724b,0x315544]
function grove(box,far,x,y,z,h,k) {
  const c=greens[k%4]
  if(k%5===1) {
    // Birches and a few autumn rowans between stands of dark spruce.
    const leaf=k%3===0?0xc47731:0x9a9d43
    box(x-.22,y,z-.22,.44,h*.63,.44,salt)
    box(x-h*.23,y+h*.32,z-h*.23,.46*h,.54*h,.46*h,leaf)
    box(x-h*.15,y+h*.86,z-h*.15,.3*h,.14*h,.3*h,leaf)
    if(!far) for(const s of [-1,1]) box(x+s*.18*h-1,y+h*.45,z-1.6,2,h*.33,3,ochre)
    return
  }
  box(x-.21,y,z-.21,.42,h*.68,.42,wood)
  const n=far?3:6
  for(let j=0;j<n;j++) {
    const r=h*.167*(1-j/n)
    box(x-r,y+h*(.2+.8*j/n),z-r,2*r,h*.8/n,2*r,j===0?0x284535:c)
  }
}

function terminal(box,far,x,east) {
  const edge=east?x+10:x+25
  const side=(a,y,z,w,h,d,c)=>box(east?edge+a:edge-a-w,y,z,w,h,d,c)
  // Tunnel portals close the tracks behind two sloping, wooded banks.
  side(0,-1.5,168,25,12.75,33,granite)
  side(0,11.25,168,25,8.35,5.25,stone)
  side(0,11.25,180,25,8.35,21,stone)
  side(0,19.6,168,25,1.08,33,granite)
  side(.53,12.65,173.25,24.47,6.95,6.75,coal)
  for(let j=0;j<4;j++) {
    side(-j*2.35-2.35,-1.5,170+j*.4,2.35,11.8-2.34*j,26,granite)
    side(0,-1.5,167-1.71*j,25,15.2-j*3.48,1.71,shale)
    side(0,13.7-3.48*j,167-1.71*j,25,.29,1.71,0x687341)
    side(-.26,19.1-j*.44,173.25,.84,.5,1.7-j*.42,shale)
  }
  side(0,20.68,168,25,.5,33,0x758047)
  for(let j=0;j<6;j++) grove(box,far,east?edge+2+j*4:edge-2-j*4,21.18,171+j*3,5+j%3*2,j+4)
  if(!far) for(let j=0;j<21;j++) {
    const h=.55+(j*17%7)*.34
    side(j*1.12,-1.47,160.31-(j%4)*.68,1.9,h+1.47,2.95,j%2?granite:shale)
  }
}

function villa(box,far,x,y,z,w,h,c,seed) {
  const roof=seed%2?0x8e4333:iron
  box(x,y,z,w,h,9,c)
  box(x-.12,y,z-.18,w+.24,.56,9.3,granite)
  const n=far?3:7
  for(let j=0;j<n;j++) {
    const a=4.62*j/n
    box(x-.37,y+h+3.1*j/n,z-.36+a,w+.74,3.1/n,9.72-2*a,roof)
  }
  box(x+w*.68,y+h+1.2,z+2,1.06,2.98,1.08,brick)
  const floors=Math.floor(h/3)
  for(let level=0;level<floors;level++) {
    const b=y+1.03+level*h/floors
    for(let i=0;i<4;i++) {
      const k=x+(i+.5)*w/4-.61
      const lit=(level*41+i*7+seed*3)%10<4
      if(!far) {
        box(k-.14,b-.14,z-.18,1.5,1.84,.2,salt)
        box(k+.59,b,z-.31,.06,1.56,.14,salt)
      }
      box(k,b,z-.24,1.22,1.56,.27,lit?amber:pane,lit ? .53 : 0)
    }
    if(!far) box(x,b-.54,z-.12,w,.12,.19,salt)
  }
  box(x+w*.5-.76,y,z-.35,1.52,2.56,.36,teal)
  if(!far) {
    box(x+w*.5-1.26,y+2.56,z-.97,2.52,.23,1,iron)
    for(const a of [x+.13,x+w-.38]) box(a,y,z-.19,.25,h,.25,salt)
    box(x-.17,y+h-.23,z-.27,w+.34,.23,.27,tin)
  }
}

function mill(box,far,x,y,z) {
  box(x,y,z,24,12,12,brick)
  box(x-.31,y+12,z-.28,24.62,.64,12.56,iron)
  for(let i=0;i<3;i++) {
    const a=x+8*i
    box(a+.17,y,z-.32,.63,12,.32,0x864231)
    for(const b of [y+1.24,y+6.84]) {
      box(a+1.38,b,z-.19,5.4,3.91,.19,iron)
      for(let j=0;j<4;j++) box(a+1.58+1.31*j,b+.21,z-.26,1.09,3.49,.08,j%2?blue:amber,j%2 ? 0 : .46)
      if(!far) for (let k=1;k<4;k++) box(a+1.58,b+.05+.93*k,z-.31,5.09,.08,.07,iron)
    }
  }
  box(x+15,y+12.64,z+2,3.2,15,3.2,brick)
  for(const a of [15,22,27]) box(x+14.83,y+a,z+1.83,3.54,.72,3.54,granite)
  box(x+15.3,y+27.72,z+2.3,.34,.34,.34,0xff4633,.95)
  // A glazed sawtooth lantern along the roofline.
  for(let j=0;j<3;j++) {
    box(x+.65+4.41*j,y+12.64,z+2,4.1,1.65,7,steel)
    box(x+.82+4.41*j,y+12.77,z+1.94,3.76,1.34,.08,skyGlass)
  }
}

function clockTower(box,far,x,y,z) {
  box(x,y,z,7.36,20.5,7.36,stone)
  for(const a of [0,6.6]) box(x+a,y,z-.24,.76,20.5,.25,salt)
  for(const h of [6.8,13.55,20.45]) box(x-.32,y+h,z-.42,8,.42,8,granite)
  for(const a of [1.71,4.82]) box(x+a,y+8.37,z-.12,.83,3.7,.12,iron)
  box(x+.98,y+14.47,z-.2,5.4,5.4,.24,iron)
  for(let k=0;k<5;k++) {
    const w=[2.6,4.16,4.85,4.16,2.6][k]
    box(x+3.68-w/2,y+14.76+k*.97,z-.29,w,.97,.11,0xf5dfaa,.29)
  }
  box(x+3.56,y+16.99,z-.37,1.42,.3,.1,coal)
  box(x+3.56,y+17.29,z-.37,.26,1.75,.1,coal)
  if(!far) for(let j=0;j<12;j++) {
    const t=j*Math.PI/6
    box(x+3.57+2.04*Math.sin(t),y+17.06+2.04*Math.cos(t),z-.36,.22,.22,.08,iron)
  }
  for(let j=0;j<8;j++) box(x-.5+j*.47,y+20.87+j*.71,z-.5+j*.47,8.36-j*.94,.71,8.36-j*.94,teal)
  box(x+3.56,y+26.55,z+3.56,.24,2.2,.24,iron)
  box(x+3.12,y+28.75,z+3.12,1.12,.8,1.12,ochre)
}

function pierWalk(box,far,x,y,z) {
  box(x,y-.27,z-9,3.3,.27,9,wood)
  for(let j=0;j<4;j++) for(const a of [x,x+3]) {
    const v=z-8.91+j*2.83
    box(a,-1.45,v,.3,y+2.15,.3,wood)
    box(a,y+.7,v,.3,.22,.3,j===0?amber:salt,j===0 ? .85 : 0)
  }
  if(!far) for(let j=0;j<22;j++) box(x,y,z-8.97+j*.41,3.3,.04,.32,0xa37e57)
}

function sail(box,far,x,z) {
  box(x,-1.17,z,9.25,1.46,2.19,teal)
  box(x+.24,.29,z-.06,8.91,.21,2.31,salt)
  box(x+4.22,.5,z+1,.13,10,.13,iron)
  box(x+2.78,.5,z+.4,3.6,.72,1.39,cream)
  const n=far?7:15
  for(let j=0;j<n;j++) {
    const w=4.59*(1-j/n)
    box(x+4.35,1.27+j*8.74/n,z+1,w,8.74/n,.14,salt)
    box(x+4.22-.83*w,1.27+j*6.92/n,z+1,.83*w,6.92/n,.14,j<n*.17?red:cream)
  }
}

// Two patches of exposed granite break up the reflection of the bridge.
// Narrow bands of wet stone and ochre rushes hug the outside of each islet.
function shallows(box,far,x,z,n) {
  for(let j=0;j<n;j++) {
    const t=j/(n-1)
    const h=.14+1.14*Math.sin(Math.PI*t)+.21*Math.sin(7*j)
    const d=2.4+3.46*Math.sin(Math.PI*t)
    const a=z+Math.sin(j*.63)-d*.5,u=x+2.29*j
    box(u,-1.4,a,2.29,h+1.4,d,granite)
    box(u,-1.37,a-1.11,2.29,h*.57+1.28,1.11,shale)
    box(u,h,a+.25,2.29,.21,d-.5,j%3?0x727443:stone)
    if (!far) {
      for(let k=0;k<4;k++) {
        const s=(j*31+k*11)%7
        box(u+.52*k,-1.36,a-1.22-.19*s,.64,.97+.13*s,1.57,k%2?granite:shale)
        if(s<3) continue
        box(u+.22+.51*k,h+.21,a+.43,.13,s*.13,.19,0xa48b4a)
        box(u+.22+.51*k,h+.21+s*.13,a+.43,.13,.23,.19,wood)
      }
    }
  }
}

// A low, open reach behind the navigation span separates the old mill
// from the stepped town. The hilltop clock can be seen over the train.
function shore(box,far,x,i) {
  const z=[199,192,201,211,198,193,201,199][i]
  const y=[3.45,1.58,2.4,.84,2.82,1.54,3.71,2.44][i]
  box(x,-1.45,z,35,y+1.25,234-z,granite)
  box(x,y-.2,z,35,.2,234-z,i===1||i===5?stone:0x758047)
  if (i===1 || i===5) {
    for(let k=0;k<8;k++) {
      box(x+1.4+4.4*k,-1.26,z-.49,.53,y+1.62,.52,wood)
      box(x+1.4+4.4*k,y+.36,z-.49,.53,.19,.52,salt)
    }
  } else {
    const n=far?4:9
    for(let j=0;j<n;j++) {
      const a=(i*8+j*11)%7
      box(x+35*j/n,-1.38,z-1-a*.47,35/n,1.38+y*(.25+a/13),1+a*.47,a%2?granite:shale)
    }
  }
  if(i===1) {
    mill(box,far,x+4,y,z+1.5)
    pierWalk(box,far,x+26,y,z)
  } else if (i===3) {
    sail(box,far,x+10,189)
    for (let j=0;j<4;j++) grove(box,far,x+4+j*3,y,z+3+j*2,4+j*1.35,j)
  } else if(i!==0 && i!==7) {
    for(let j=0;j<2;j++) {
      const c=[brick,cream,ochre,salt,red,blue][(i+j*3)%6]
      villa(box,far,x+1+j*15,y,z+1+j*3,12+j,6+3*((i+2*j)%3),c,3*i+j)
    }
    if(i===4) clockTower(box,far,x+7,y,z+15)
    if(i===5) pierWalk(box,far,x+5,y,z)
  }
  if(i!==3) {
    const n=i===0||i===7?8:4
    for (let j=0;j<n;j++) {
      if (i===4 && j===1) continue
      const a=x+2.6+29*j/(n-1)
      const h=7+(i*13+j*3)%8
      grove(box,far,a,y,z+14+(j*5)%9,h,i*13+j)
    }
  }
}

export function viaduct(box,far,i) {
  const x=-29+35*i
  shore(box,far,x,i)
  deck(box,far,x,i)
  if(i===2) shallows(box,far,x+2,166,7)
  if(i===6) shallows(box,far,x+5,163,9)
  if(i===0 || i===7) terminal(box,far,x,i===7)
  if(i===4) coach(box,far,0)
  if(i===5) {
    coach(box,far,1)
    coach(box,far,2)
  }
  if(i===6) coach(box,far,3)
}
