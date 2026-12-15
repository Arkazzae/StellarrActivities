// The north bank faces +Z. Measure depth from each quay lip so the six
// sections can step back into the inlet and open up long diagonal views.
const fronts = [-31,-24,-29,-22,-37,-27]
const soot=0x29343b, iron=0x41494b, slate=0x465563, copper=0x34716c
const stone=0x807d72, ashlar=0xaaa18d, sand=0xd1bb93, chalk=0xeee2be
const spruce=0x284e44, pine=0x456750, moss=0x788446, leaf=0x608350
const bay=0x245357, blue=0x426883, rust=0x783726, clay=0xa44930
const red=0xb33928, ochre=0xd1934b, brass=0xd6a248, wood=0x624338
const glass=0x304650, sky=0x6a878e, amber=0xffb965, pearl=0xffdb94
const walk=1.12

// A raised terrace behind the first row. Gaps between its buildings
// are sightlines to the forest and hills on the far side of the water.
const ridge = [
  [[11,8,2,clay],[22,10,3,sand]],
  [[1,11,4,ochre],[15,9,5,clay],[25,8,3,stone]],
  [[1,9,2,stone],[19,12,3,clay]],
  [[1,12,4,sand],[14,8,5,copper],[23,10,4,ochre]],
  [[21,11,2,stone]],
  [[2,9,4,clay],[12,12,5,stone]],
]

export function town(box,far,i) {
  function b(x,y,z,w,h,d,c,glow=0) {
    box(42+34*i+x,y,fronts[i]+z,w,h,d,c,glow)
  }
  function tier(x,y,z,r,h,c,glow=0) {
    b(x-r,y,z-r,2*r,h,2*r,c,glow)
  }
  function tree(x,z,h,k,evergreen=false,ground=walk) {
    const greens=[spruce,pine,leaf,moss]
    const block=(dx,u,dz,r,t,c)=>tier(x+h*dx,ground+h*u,z+h*dz,h*r,h*t,c)
    block(0,0,0,.026,.64,wood)
    if(evergreen) {
      const n=far?3:6
      for(let j=0;j<n;j++)
        block(.012*Math.sin(j),.21+.68*j/n,0,.172-.149*j/n,.68/n+.11,greens[(k+j)%2])
      return
    }
    block(0,.35,0,.244,.44,greens[k%3])
    block(-.02,.68,.03,.165,.32,greens[1+k%2])
    if(far) return
    for(let j=0;j<7;j++) {
      const a=j*2.39+k*3.1
      const u=.29+((k+4*j)%8)*.055
      block(.19*Math.cos(a),u,.19*Math.sin(a),.12-(j%3)*.016,.26,greens[(k+j)%4])
    }
  }

  function lamp(x,z) {
    tier(x,walk,z,.18,.62,soot)
    tier(x,walk+.62,z,.071,3.54,iron)
    tier(x,walk+4.16,z,.31,.16,iron)
    tier(x,walk+4.32,z,.235,.67,pearl,1)
    tier(x,walk+4.99,z,.35,.17,iron)
    tier(x,walk+5.16,z,.13,.19,brass)
  }

  // Double-hung windows, contrasting jambs and occasional shutter pairs.
  function windowAt(x,y,z,k,shutters=false) {
    const warm=k%9<3
    if(!far) b(x-.76,y-.1,z,1.52,1.94,.13,k%4===0?sand:chalk)
    b(x-.64,y,z+(far?0:.13),1.28,1.7,.095,warm?amber:k%4===1?sky:glass,warm?.52:0)
    if(far) return
    b(x-.048,y,z+.225,.096,1.7,.05,iron)
    b(x-.64,y+1.09,z+.225,1.28,.085,.05,iron)
    b(x-.86,y-.18,z,1.72,.15,.39,ashlar)
    if(shutters) for(const side of [-1,1]) {
      b(x+side*1.04-.23,y-.05,z,.46,1.81,.16,bay)
      for(const u of [.25,1.37]) b(x+side*1.04-.23,y+u,z+.16,.46,.085,.04,spruce)
    }
  }

  // Two orientations of the roof ridge. A front-facing gable exposes
  // masonry beneath both slopes, with a matching return at the back.
  function roof(x,y,z,w,d,rise,wall,tile,end) {
    const n=far?5:12
    const step=(end?w:d)*.5/n, up=rise/n
    if(!end) {
      for(let j=0;j<n;j++)
        b(x-.24,y+j*up,z-d-.33+j*step,w+.48,up,d+.66-2*j*step,tile)
      b(x-.26,y+rise,z-d*.5-.24,w+.52,.2,.48,iron)
      return
    }
    for(let j=0;j<n;j++) {
      const edge=step*j, left=x+edge, right=x+w-edge
      b(left,y+j*up,z-d,right-left,up,d,wall)
      for(const a of [left-.25,right-step-.09]) {
        b(a,y+j*up,z-d-.22,step+.34,up+.13,d+.59,tile)
        if(!far) b(a,y+up*j,z+.37,step+.34,up,.12,chalk)
      }
    }
    b(x+w*.5-step,y+rise,z-d-.26,step*2,.24,d+.69,tile)
  }

  function shade(x,y,z,w,c) {
    b(x,y,z,w,.29,1.62,c)
    if(far) return
    const n=Math.floor(w/.72)
    for(let j=0;j<n;j++) {
      const a=x+j*w/n, tint=j%2?chalk:c
      if(j%2) b(a,y+.29,z,w/n,.04,1.62,tint)
      b(a,y-.27,z+1.62,w/n,.56,.14,tint)
    }
    for(const a of [x+.12,x+w-.22]) b(a,walk,z+1.5,.1,y-walk,.1,iron)
  }

  function balcony(x,y,z,w) {
    b(x,y,z,w,.16,1.22,ashlar)
    b(x,y+1.1,z+1.1,w,.1,.12,iron)
    for (const a of [x,x+w-.1]) b(a,y+.16,z,.1,1.04,1.1,iron)
    if(far) return
    for(let j=0;j<w;j+=.32) b(x+j,y+.16,z+1.12,.06,.94,.06,iron)
    for(const a of [x+.32,x+w-1.82]) {
      b(a,y+.81,z+1.22,1.5,.29,.43,rust)
      b(a-.06,y+1.1,z+1.22,1.62,.21,.45,spruce)
      for(let j=0;j<4;j++) b(a+j*.39,y+1.31,z+1.3,.28,.18,.27,j===1?chalk:red)
    }
  }

  function building(x,z,w,floors,wall,end,k,shop=false) {
    const d=9+k%4, h=floors*3.18+.36, top=walk+h, mid=x+w/2
    const trim=k%3?chalk:sand, tile=[slate,soot,rust,copper][k%4]
    b(x,walk,z-d,w,h,d,wall)
    b(x-.09,walk,z-d-.09,w+.18,.52,d+.18,stone)
    b(x-.17,top-.36,z-d-.17,w+.34,.36,d+.34,trim)
    const rise=end?w*.48:3.3
    roof(x,top,z,w,d,rise,wall,tile,end)
    if(end) {
      windowAt(mid,top+.35,z,k+8)
      if(!far) {
        b(mid-.16,top+2.42,z,.32,.27,1.25,wood)
        b(mid-.065,top+1.76,z+1.01,.13,.66,.13,iron)
        if(i===5 || i===3) for(let j=1;j<=4;j++) {
          for(const side of [-1,1]) b(mid+side*(.83+j*.56),top,z,.11,
            Math.max(.22,rise-1.12-j*.6),.14,wood)
        }
      }
    } else {
      for(const a of [x+w*.29,x+w*.71]) {
        b(a-1,top+.36,z-d*.33,2,1.79,1.92,wall)
        b(a-1.11,top+2.15,z-d*.33-.12,2.22,.3,2.2,iron)
        b(a-.56,top+.61,z-d*.33+1.92,1.12,1.29,.1,glass)
      }
    }
    const flue=x+w*.74
    b(flue,top+.4,z-d*.67,.91,rise+.9,.94,rust)
    b(flue-.1,top+rise+1.3,z-d*.67-.1,1.11,.22,1.14,iron)
    const bays=Math.max(2,Math.floor(w/2.65))
    if(i===1 && shop) balcony(x+.73,walk+3.46,z,w-1.46)
    if(i===3 && shop) balcony(x+1.42,walk+3.46,z,w-2.84)
    for(let j=1;j<floors;j++) {
      for(let a=0;a<bays;a++) {
        const u=x+(a+.5)*w/bays, y=walk+.82+3.18*j
        windowAt(u,y,z,19*k+7*a+11*j,k%3===0 && j===1)
      }
      if(far) continue
      if(i===5 && end) {
        b(mid-.96,walk+3.18*j,z,1.92,2.77,.56,wood)
        for(const y of [.34,2.38]) b(mid-.96,walk+3.18*j+y,z+.56,1.92,.14,.12,iron)
        b(mid-.08,walk+3.18*j,z+.56,.16,2.77,.09,soot)
      }
      if(j===1 || k%2) b(x,walk+3.18*j,z,w,.17,.19,trim)
      for(const side of [x-.09,x+w]) for(const u of [.26,.59,.83])
        b(side,walk+.8+3.18*j,z-d*u,.09,1.63,1.18,glass)
    }
    if(!far) {
      for(const a of [x,x+w-.23]) b(a,walk+.5,z,.23,h-.86,.17,trim)
      b(x+w-.32,walk,z+.17,.15,h-.3,.14,iron)
      for(const y of [walk+.43,walk+3.08]) b(x,y,z,w,.18,.28,ashlar)
    }
    if(shop) {
      b(x+.56,walk+.52,z,w-1.12,2.31,.23,bay)
      for(let j=0;j<bays;j++) {
        b(x+.76+j*(w-1.32)/bays,walk+.72,z+.23,(w-1.32)/bays-.27,1.77,.14,
          j%2?pearl:sky,j%2?.34:0)
      }
      b(x+.76,walk,z+.37,1.38,2.44,.15,soot)
      if(!far) b(x+.94,walk+.86,z+.52,1,1.38,.05,glass)
      shade(x+.4,walk+2.86,z,w-.8,k%2?clay:copper)
    } else {
      const gap=w*.4
      b(mid-gap/2-.16,walk,z,gap+.32,2.98,.24,sand)
      b(mid-gap/2,walk,z+.24,gap,2.76,.11,k%2?wood:bay)
      for(const a of [x+1.15,x+w-1.15]) windowAt(a,walk+.91,z,k)
      if(!far) {
        for(let j=0;j<4;j++) b(mid-gap*.47+j*gap*.245,walk+1.79,z+.35,gap*.205,.62,.06,glass)
        b(mid-.07,walk,z+.35,.14,2.76,.1,iron)
        b(mid-gap/2-.29,walk+2.94,z,gap+.58,.18,.83,slate)
      }
    }
  }

  // Slender, recessed back streets, mostly seen between rooflines.
  function background() {
    b(0,walk,-39,34,2.6,18,0x646e54)
    for(const [x,w,floors,paint] of ridge[i]) {
      const z=-22-(x+i)%5, h=3.25*floors+.5, y=walk+2.6
      b(x,y,z-9,w,h,9,paint)
      roof(x,y+h,z,w,9,3.4,paint,(x+i)%2?slate:rust,false)
      b(x+w*.24,y+h+1,z-5,.74,4.1,.81,wood)
      for(let j=0;j<floors;j++) {
        if(far) b(x+.65,y+j*3.25+.84,z,w-1.3,1.53,.1,glass)
        else for(let a=0;a<3;a++) {
          const u=x+(a+.5)*w/3, lit=(a+j+x)%8===0
          b(u-.65,y+j*3.25+.84,z,1.3,1.65,.12,lit?amber:glass,lit?.4:0)
          b(u-.78,y+j*3.25+.7,z,1.56,.14,.22,ashlar)
        }
      }
    }
  }

  // Civic campanile aligned with the avenue at x = 120.5 m. The solid
  // clock chamber gives way to an open bell stage and a verdigris cupola.
  function clocktower() {
    const x=10.5, z=-13
    tier(x,walk,z,4.7,2.1,ashlar)
    tier(x,3.22,z,4.12,18.78,sand)
    tier(x,22,z,4.49,.62,ashlar)
    tier(x,22.62,z,4.2,6.6,ochre)
    tier(x,29.22,z,4.64,.52,chalk)
    tier(x,29.74,z,4.86,.42,copper)
    for(const a of [-1,1]) for(const u of [-1,1]) {
      tier(x+3.99*a,3.22,z+3.99*u,.29,18.78,chalk)
      tier(x+3.18*a,30.16,z+3.18*u,.52,3.94,sand)
    }
    for(const angle of [0,1,-1]) {
      const wall=(a,y,out,w,h,d,c,lit=0)=>{
        if(!angle) b(x+a,y,z+out,w,h,d,c,lit)
        else b(x+(angle>0?out:-out-d),y,z+a,d,h,w,c,lit)
      }
      for(const a of [-2.2,1.34]) wall(a,14.4,4.12,.86,5.94,.13,glass)
      wall(-1.3,1.24,4.12,2.6,4.3,.19,soot)
      wall(-1.55,5.15,4.12,3.1,.4,.92,chalk)
      wall(-2.39,23.53,4.2,4.78,4.78,.24,bay)
      wall(-1.83,24.09,4.44,3.66,3.66,.14,pearl,.66)
      if(!far) {
        for(const s of [-1,1]) {
          wall(s>0?1.83:-2.12,24.94,4.44,.29,1.96,.14,pearl,.66)
          wall(-.98,s>0?27.75:23.8,4.44,1.96,.29,.14,pearl,.66)
          wall(-.08,25.81+1.79*s,4.58,.16,.28,.05,iron)
          wall(1.79*s-.14,25.84,4.58,.28,.16,.05,iron)
        }
        wall(-.11,25.81,4.58,.22,1.61,.12,soot)
        wall(-1.25,25.81,4.58,1.29,.22,.12,soot)
        wall(-.19,25.73,4.7,.38,.38,.12,brass)
        for(const y of [8.2,12.7]) for(const a of [-2.2,1.09]) {
          wall(a,y,4.12,1.11,2.57,.14,bay)
          for(let j=0;j<4;j++) wall(a,y+.42+j*.56,4.26,1.11,.12,.17,iron)
        }
      } else {
        wall(-.15,25.77,4.58,.3,1.67,.12,soot)
        wall(-1.25,25.77,4.58,1.3,.3,.12,soot)
      }
    }
    tier(x,31.4,z,1.01,2.7,brass)
    tier(x,31.14,z,1.39,.31,ochre)
    tier(x,30.82,z,.3,.32,iron)
    tier(x,34.1,z,4.44,.35,soot)
    const n=far?5:12
    for(let j=0;j<n;j++) {
      const t=j/n
      tier(x,34.45+t*5,z,1.15+3.1*(1-t)**2,5/n,copper)
      tier(x,41.02+t*7,z,.14+1.57*(1-t)**1.5,7/n,copper)
    }
    tier(x,39.45,z,1.27,1.56,soot)
    tier(x,39.58,z,1.29,1.19,amber,.44)
    tier(x,40.92,z,1.75,.22,brass)
    tier(x,47.9,z,.1,2.47,brass)
    b(x+.1,49.12,z-.05,1.68,.64,.1,red)
  }

  // A low colonnade around the square keeps the clock visible above
  // the roofline. Flags flank the stairs down to the passenger landing.
  function square() {
    b(19.2,walk,-6.99,13.7,.39,3.54,ashlar)
    b(19,5.25,-7,14.1,.38,3.82,chalk)
    for(let j=0;j<5;j++) {
      const a=19.75+j*3.13
      b(a,walk+.39,-4.41,.63,3.74,.65,sand)
      if(far) continue
      for(const y of [walk+.39,4.91]) b(a-.15,y,-4.52,.93,.34,.87,chalk)
      if(j===4) continue
      for(let k=0;k<3;k++) {
        b(a+.63,4.21+k*.32,-4.34,.14+k*.2,.33,.51,ashlar)
        b(a+2.99-k*.2,4.21+k*.32,-4.34,.14+k*.2,.33,.51,ashlar)
      }
      tier(a+1.84,4.88,-5.24,.24,.37,pearl,.83)
    }
    for(let j=0;j<4;j++)
      b(19.87+j*.64,5.63+j*.24,-7,12.36-j*1.28,.24,3.47,copper)
    for(const a of [5.66,17.92]) {
      tier(a,walk,-1.69,.096,7.36,chalk)
      tier(a,walk+7.36,-1.69,.13,.23,brass)
      for(let j=0;j<3;j++) {
        const x=a+.096+j*.96
        b(x,walk+5.51-j*.18,-1.76,.96,1.69,.15,red)
        b(x,walk+6.21-j*.18,-1.78,.96,.29,.19,chalk)
      }
      b(a+.8,walk+5.51,-1.81,.23,1.69,.25,chalk)
    }
  }

  function quay() {
    b(0,-1.7,-40,34,walk+1.7,39.6,stone)
    b(0,-1.7,-.4,34,1.47,.52,iron)
    b(0,-.23,-.4,34,1.11,.52,stone)
    b(0,.88,-.4,34,.24,.68,ashlar)
    for(let j=0;j<8;j++) {
      const x=.66+j*4.25
      if(i===2 && (j===2 || j===3)) continue
      b(x,-1.15,.12,.38,2.72,.47,wood)
      if(far) continue
      b(x-.03,1.57,.09,.44,.17,.53,chalk)
      for(const y of [.23,1.26]) b(x-.02,y,.1,.42,.13,.51,iron)
      if(j%3===0) {
        b(x+.9,walk,-.65,.32,.5,.32,iron)
        b(x+.73,walk+.5,-.68,.66,.17,.38,brass)
      }
    }
    if(far) return
    for(let k=0;k<2;k++) for(let j=0;j<14;j++)
      b(j*2.35+.86*k,-.13+.48*k,.12,2.26,.41,.035,(j+k)%3?0x878070:0x736e63)
    for(const x of i%2?[2,25]:[5,30]) lamp(x,-1.42)
  }

  // A clinker hull with tapered bow and stern and a contrasting sheer.
  function vessel(x,z,c,kind) {
    const hull=kind===1?10:13
    for(let j=0;j<4;j++) {
      const a=j*.45
      b(x+a,-.86,z-1.42+a*.46,hull-2*a,1.34+j*.12,2.84-a*.92,c)
    }
    b(x+.58,.83,z-1.21,hull-1.16,.19,2.42,chalk)
    b(x+1.16,1.02,z-.89,hull-2.32,.08,1.78,wood)
    if(kind===1) {
      // Low passenger launch.
      b(x+1.61,1.1,z-.97,6.7,1.56,1.94,chalk)
      b(x+1.83,1.58,z-1,6.24,.92,2.01,glass)
      b(x+1.45,2.66,z-1.16,7.02,.18,2.32,c)
      if(!far) for(let j=0;j<6;j++) b(x+2+j,1.58,z+1.01,.12,.92,.09,chalk)
    } else {
      b(x+6.84,1.1,z-1.08,3.88,1.01,2.16,chalk)
      b(x+7.13,2.11,z-.98,3.3,1.16,1.96,glass)
      b(x+6.96,3.27,z-1.08,3.64,.2,2.16,c)
      b(x+9.36,3.47,z-.22,.42,.82,.44,iron)
      b(x+9.27,4.29,z-.31,.6,.35,.62,red)
      const mast=kind===2?11.8:7.6
      tier(x+5.25,1.1,z,.102,mast,wood)
      b(x+4,1.1+mast*.74,z-.12,3.2,.15,.24,iron)
      b(x+5.35,mast+.2,z-.07,1.64,.8,.14,red)
      if(kind===2) {
        // A reefed linen sail against the mast and a second canvas jib.
        const n=far?5:14
        for(let j=0;j<n;j++) {
          const t=j/n
          b(x+5.35,4.06+t*7.26,z-.13,4.58*(1-t),7.26/n,.26,chalk)
          b(x+.62+t*4.26,1.65+t*8.21,z-.14,4.26*(1-t),8.21/n,.28,sand)
        }
      }
      if(!far) {
        for(const side of [-1,1]) for(let j=0;j<24;j++) {
          const dx=side<0?-4.6:5.72, dz=side<0?.42:-.49
          const t=j/24
          b(x+5.23+dx*t+Math.min(0,dx/24),1.1+mast*(.73-(j+1)*.73/24),z+dz*t,
            Math.abs(dx/24)+.041,.73*mast/24+.025,.053,iron)
        }
        for(const a of [7.2,8.26,9.24,10.22]) b(x+a,2.11,z+.98,.15,1.16,.09,chalk)
        for(const a of [1.73,3.54]) {
          b(x+a,1.1,z-.76,1.46,.94,1.52,ochre)
          b(x+a+.51,1.1,z+.76,.16,.94,.055,iron)
        }
      }
    }
    if(far) return
    for(let j=0;j<3;j++) {
      const a=x+hull*(.25+j*.24)
      b(a,.36,z+1.28,.6,.7,.25,soot)
      b(a+.16,.5,z+1.53,.28,.36,.04,c)
    }
    b(x+1.37,1.1,z-.08,.12,1.27,.16,iron)
    b(x+1.31,2.37,z-.12,.24,.26,.24,amber,1.2)
  }

  function pontoon(x,n) {
    b(x,.13,0,n,.36,2.1,wood)
    for(let j=0;j<n-.5;j+=2.6) {
      b(x+j,-1.23,1.9,.27,2.59,.31,iron)
      if(!far) b(x+j,1.36,1.9,.27,.15,.31,red)
    }
    if(far) return
    for(let j=0;j<n-.45;j+=.47) b(x+j,.49,.33,.41,.07,1.69,0x946749)
  }

  function stall(x,z,c) {
    b(x,walk,z,4.6,.89,1.25,bay)
    b(x-.12,walk+.89,z-.12,4.84,.12,1.52,sand)
    for(const a of [x,x+4.4]) b(a,walk,z-.17,.13,2.76,.14,wood)
    b(x-.25,walk+2.72,z-.76,5.1,.23,2.54,c)
    if(far) return
    for(let j=0;j<9;j++) {
      const a=x-.25+j*5.1/9
      b(a,walk+2.45,z+1.78,5.1/9,.5,.15,j%2?chalk:c)
      if(j%2) b(a,walk+2.95,z-.76,5.1/9,.06,2.54,chalk)
    }
    for(let j=0;j<3;j++) {
      b(x+.12+j*1.52,walk+1.01,z+.06,1.27,.26,1.11,wood)
      for(let k=0;k<4;k++) b(x+.22+j*1.52+k*.28,walk+1.27,z+.17,.21,.17,.9,j===2?ochre:sky)
    }
  }

  function viaduct() {
    // Landing steps and two short stone arches spanning the recessed bay.
    for(const a of [3,20]) {
      b(a,-1.63,0,3.8,4.78,5.1,stone)
      b(a-.27,.77,0,4.34,.42,5.37,ashlar)
      for(let j=0;j<4;j++) b(a-.81*j,1.31+.46*j,1.15,3.8+1.62*j,.46,3.95,stone)
    }
    b(0,3.15,1.15,34,.7,4.15,iron)
    b(0,3.85,1.15,34,.21,4.24,ashlar)
    for(const z of [1.32,5.12]) {
      b(0,5.22,z,34,.11,.13,iron)
      for(let a=.46;a<34;a+=far?4:1.04) b(a,4.06,z,.1,1.16,.11,iron)
      if(!far) b(0,4.56,z,34,.11,.13,iron)
    }
    for(const x of [1,30]) for(let j=0;j<8;j++)
      b(x,walk,-3.69+j*.62,2.63,(j+1)*.3675,.63,ashlar)
    for(const x of [0,30.5]) b(x,-1.32,1.15,3.5,4.47,4.12,stone)
  }

  background()
  quay()
  switch(i) {
    case 0:
      // Pine headland and two fishing sheds at the foot of the hill.
      for(let j=0;j<7;j++) tree(2+j*1.65,-4-(j%3)*5,6.6+(j*7)%6,j,true)
      building(12,-5.7,8.2,1,clay,true,1)
      building(21.3,-4.3,10.8,2,ochre,true,0)
      pontoon(12,19)
      vessel(3,4.1,red,2)
      vessel(20,4.4,bay,1)
      break
    case 1:
      // Merchant houses, painted shopfronts and a moored water taxi.
      building(.55,-5.6,9,3,ochre,true,6,true)
      building(10.27,-4.48,10.9,4,clay,false,3,true)
      building(23.87,-6,9.1,3,copper,true,4)
      tree(22,-3.14,7,2)
      pontoon(5,13)
      vessel(7,4.04,blue,1)
      break
    case 2:
      clocktower()
      building(19.2,-7,13.7,3,sand,false,1)
      square()
      tree(2.9,-8.4,8.25,4)
      tree(17.65,-4.49,8.7,5)
      tree(31.3,-3.68,6.8,3)
      for(let j=0;j<8;j++) b(7.21,-.74,.19+j*.46,9.3,1.86-j*.215,.47,ashlar)
      for(const x of [6.9,16.51]) b(x,-1,0,.39,2.55,3.89,stone)
      break
    case 3:
      // A twin-gabled fish exchange under canvas. Leave the auction
      // tables low enough to glimpse the old town above the roofs.
      building(.6,-7.2,9.14,1,rust,true,4)
      building(10.25,-7.2,9.14,1,rust,true,4)
      building(21.6,-6.42,11.46,2,blue,false,2,true)
      for(const x of [2.4,8.05,13.71]) stall(x,-4.18,x===8.05?blue:red)
      pontoon(19,13)
      vessel(9,4.37,copper,0)
      break
    case 4:
      // A low crossing opens a window through to the wooded ridge.
      for(let j=0;j<7;j++) tree(2.71+j*2.7,-9.6-j%3*3.1,6+(j*5)%8,j,j%2===0)
      tree(24,-4.5,8,2)
      tree(29.4,-5.2,7,3)
      viaduct()
      vessel(15,9.23,rust,2)
      break
    case 5:
      // Bonded warehouses leading into the industrial eastern harbour.
      building(.9,-4.18,10,3,clay,true,5)
      building(11.62,-6.83,10,3,rust,true,6)
      building(22.28,-7,10.87,1,ochre,false,1)
      for(let j=0;j<7;j++) tier(26.36,walk+j*3.82,-19,1.72-.11*j,3.82,j===5?sand:clay)
      tier(26.36,walk+26.74,-19,1.27,.49,soot)
      if(!far) {
        for(let j=0;j<7;j++) tier(26.36,walk+j*3.82+.24,-19,1.8-.11*j,.12,iron)
        b(26.23,walk+27.23,-19.13,.26,.34,.26,red,2)
      }
      pontoon(3,20)
      vessel(7,4.13,soot,0)
      break
  }
}
