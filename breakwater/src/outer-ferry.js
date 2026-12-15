// M/V Tern, a small passenger steamer waiting for the west berth.
// Stations run aft from the bow (z=91) in metres. The midship section
// is 7.1 m across, leaving space for the rails and outboard fenders.
const navy=0x203951, blue=0x2d5870, tar=0x1e292f, iron=0x40525d
const ivory=0xede3c7, cream=0xcab994, varnish=0x955734, teak=0xb78353
const oxide=0x8c3628, red=0xc63721, vermilion=0xf05a23, ochre=0xe6a13e
const brass=0xc59145, pane=0x304955, reflection=0x557789, glow=0xffc777
const nameplate = [
  [31,21,4,4,4,4,14], [31,16,16,30,16,16,31],
  [30,17,17,30,20,18,17], [17,25,25,21,19,19,17],
]

export function ferry(box,far) {
  function b(x,y,z,w,h,d,c,lit=0) {
    box(214+x,y,91+z,w,h,d,c,lit)
  }
  function centre(y,z,r,h,d,c,lit=0) {
    b(-r,y,z,2*r,h,d,c,lit)
  }
  function side(s,x,y,z,w,h,d,c,lit=0) {
    b(s<0?-x-w:x,y,z,w,h,d,c,lit)
  }

  // The forward stations sweep in to a narrow stem, the after stations
  // are broader and terminate in a short transom. Raise the bow in steps.
  const bow=far?6:14, stern=far?3:8
  const forward=t=>.06+.94*(1-(1-t)**1.56)
  function belt(y,h,r,c) {
    centre(y,5.5,r,h,12.7,c)
    for(let j=0;j<bow;j++)
      centre(y,j*5.5/bow,r*forward((j+.5)/bow),h,5.5/bow,c)
    for(let j=0;j<stern;j++) {
      const t=(j+.5)/stern
      centre(y,18.2+j*3.8/stern,r*Math.sqrt(1-.84*t*t),h,3.8/stern,c)
    }
  }
  belt(-1.32,.99,3.28,oxide)
  belt(-.33,.16,3.41,ivory)
  belt(-.17,1.35,3.5,navy)
  belt(1.18,.19,3.59,tar)
  belt(1.37,.19,3.53,ivory)
  const deck=1.56, upper=4.52
  centre(deck,5.5,3.41,.06,12.7,teak)
  for(let j=0;j<bow;j++) {
    const t=(j+.5)/bow, h=.13+.63*(1-t)**2
    for(const s of [-1,1]) {
      // Wider at the stem where the taper changes most quickly.
      const a=3.48*forward(j/bow)-.16, w=3.48*forward(t)-a
      side(s,a,deck,5.5*j/bow,w,h,5.5/bow,ivory)
      if(!far) side(s,a,deck+h,5.5*j/bow,w+.035,.065,5.5/bow,varnish)
    }
  }

  function plaque(s) {
    side(s,3.5,.015,8.48,.055,1.035,4.2,brass)
    side(s,3.555,.075,8.55,.045,.915,4.06,navy)
    if(far) return
    for(const [j,glyph] of nameplate.entries()) for(const [row,bits] of glyph.entries()) {
      for(let k=0;k<5;k++) {
        const col=j*6+k
        if(bits&(16>>k)) side(s,3.6,.147+(6-row)*.11,8.855+(s<0?col:22-col)*.15,.04,.11,.15,ivory)
      }
    }
  }
  function ring(s,x,y,z) {
    // Orange quadrants, white bindings and an open centre.
    side(s,x-.14,y+.25,z-.07,.14,.26,.14,iron)
    for(const k of [-1,1]) {
      side(s,x,y+k*.34-.075,z-.29,.15,.15,.58,vermilion)
      side(s,x,y-.265,z+k*.34-.075,.15,.53,.15,vermilion)
      if(far) continue
      side(s,x,y+k*.34-.08,z-.066,.16,.16,.132,ivory)
      side(s,x,y-.066,z+k*.34-.08,.16,.132,.16,ivory)
      for(const q of [-1,1]) side(s,x,y+k*.26-.09,z+q*.26-.09,.15,.18,.18,vermilion)
    }
  }
  function rail(s,x,y,z,d) {
    const count=Math.ceil(d/(far?2.45:1.04))
    for(let j=0;j<=count;j++) side(s,x,y,z+j*(d-.065)/count,.065,.97,.065,ivory)
    side(s,x-.02,y+.97,z,.105,.093,d,varnish)
    if(!far) for(const dy of [.34,.68]) side(s,x,y+dy,z,.05,.047,d,cream)
  }

  // A continuous saloon with a panelled boarding vestibule in the middle.
  centre(deck,5.27,2.38,2.58,12.93,ivory)
  centre(4.14,4.64,3.32,.28,14.18,navy)
  centre(4.42,4.58,3.36,.1,14.3,teak)
  centre(4.05,5.08,2.61,.09,13.33,cream)
  for(const s of [-1,1]) {
    plaque(s)
    for(const z of [6.3,7.53,13.77,15.11,16.45,17.79]) {
      side(s,3.5,.3,z-.21,.06,.42,.42,brass)
      side(s,3.56,.36,z-.15,.045,.3,.3,tar)
    }
    for(const z of [5.82,8.41,10.03,12.45,15.56,17.95])
      side(s,3.13,deck,z,.118,4.14-deck,.118,ivory)
    for(const a of [5.55,12.32]) {
      side(s,2.38,2.26,a,.1,1.68,5.5,varnish)
      for(let j=0;j<4;j++) {
        const z=a+.11+1.35*j, lit=(j===1 || (j===3 && a>10))
        side(s,2.48,2.38,z,.051,1.43,1.23,lit?glow:pane,lit?.53:0)
        if(far) continue
        side(s,2.531,3.47,z,.058,.068,1.23,cream)
        side(s,2.531,2.38,z+.58,.052,1.09,.065,cream)
      }
      side(s,2.38,2.13,a-.08,.24,.13,5.7,brass)
    }
    side(s,2.38,1.62,11.1,.14,2.36,1.18,blue)
    side(s,2.52,2.53,11.24,.07,1.22,.9,reflection)
    if(!far) {
      side(s,2.52,2.4,11.19,.13,.06,.24,brass)
      side(s,2.38,1.62,5.27,.12,.43,5.77,blue)
      side(s,2.38,1.62,12.31,.12,.43,5.89,blue)
      for(const z of [6.2,9.37,12.79,16.33]) {
        side(s,3.42,.51,z,.11,1.77,.08,iron)
        side(s,3.53,.21,z-.19,.34,1.16,.45,tar)
        side(s,3.5,.34,z-.23,.41,.13,.53,iron)
        side(s,3.5,1.16,z-.23,.41,.13,.53,iron)
      }
    }
    rail(s,3.26,1.62,5.5,4.6)
    rail(s,3.26,1.62,12.47,5.73)
    rail(s,3.17,upper,4.75,13.95)
    ring(s,3.33,2.16,7.3)
    ring(s,3.28,5.07,13.46)
    if(!far) ring(s,3.33,2.16,15.01)
    // A chain across the boarding gap and a pair of white tread plates.
    side(s,3.15,2.36,10.07,.041,.046,2.42,iron)
    side(s,2.63,1.62,10.39,.86,.06,1.84,cream)
  }

  // Wheelhouse and varnished frames, with projecting bridge wings.
  centre(upper,5.01,2.37,2.37,3.66,ivory)
  centre(5.43,4.96,2.45,1.32,3.76,varnish)
  centre(6.88,4.69,2.73,.19,4.27,navy)
  centre(7.07,4.81,2.61,.13,4.03,ivory)
  for(const s of [-1,1]) {
    for(let j=0;j<3;j++) {
      const z=5.1+1.19*j
      side(s,2.45,5.53,z,.068,1.14,1.08,j===1?reflection:pane)
      if(!far) side(s,2.518,6.41,z,.047,.05,1.08,cream)
    }
    side(s,2.37,upper,5.11,.7,.76,1.21,ivory)
    side(s,2.37,5.28,5.05,.77,.15,1.32,brass)
    side(s,2.6,6.73,5.16,.34,.29,.69,navy)
    side(s,2.94,6.76,5.26,.12,.19,.46,s<0?red:0x38be87,1.25)
    if(!far) ring(s,2.46,4.99,7.65)
  }
  for(let k=0;k<5;k++) {
    const x=-2.29+.938*k
    b(x,5.55,4.89,.83,1.09,.07,k%2?reflection:pane)
    if(!far) b(x+.12,5.68,4.84,.06,.78,.05,tar)
  }

  // Three bands wrapping a gently raked funnel. The black lip projects
  // over the crown, with the old line's pennant painted on either side.
  function funnel(y,h,z,r,c) {
    centre(y,z-r,r*.65,h,r*2,c)
    for(const s of [-1,1]) {
      side(s,r*.65,y,z-r*.84,r*.22,h,r*1.68,c)
      side(s,r*.87,y,z-r*.52,r*.13,h,r*1.04,c)
    }
  }
  centre(upper,9.43,1.58,.42,3.54,navy)
  centre(4.94,9.57,1.46,.17,3.29,cream)
  funnel(5.11,.47,10.96,1.34,iron)
  funnel(5.58,1.02,11.06,1.14,ochre)
  funnel(6.6,1.18,11.19,1.14,navy)
  funnel(7.78,.76,11.32,1.14,ochre)
  funnel(8.54,.41,11.38,1.17,tar)
  funnel(8.95,.16,11.38,1.24,iron)
  for(const s of [-1,1]) {
    side(s,1.14,6.99,10.73,.049,.4,.92,ivory)
    side(s,1.189,6.84,11.02,.051,.7,.33,vermilion)
    // Gooseneck ventilators, flared mouths with vermilion linings.
    side(s,1.58,upper,11.76,.39,1.83,.4,cream)
    side(s,1.51,6.22,11.31,.53,.52,.85,ivory)
    side(s,1.46,6.15,11.13,.63,.66,.23,cream)
    side(s,1.54,6.23,11.06,.47,.5,.07,red)
  }

  // Mast, radar bar, bell and steam whistle.
  centre(7.2,6.27,.28,.59,.56,iron)
  centre(7.79,6.46,.093,3.42,.19,ivory)
  centre(8.23,6.43,1.08,.16,.25,navy)
  centre(9.92,6.46,1.47,.11,.21,ivory)
  centre(11.21,6.41,.148,.23,.29,glow,1.36)
  b(-.95,7.2,5.49,.16,.42,.16,iron)
  b(-1.04,7.62,5.06,.34,.31,.89,brass)
  b(-1.12,7.53,4.87,.5,.5,.19,brass)
  b(-1.04,7.61,4.81,.34,.34,.06,tar)
  centre(7.2,8.06,.18,.7,.36,navy)
  centre(7.9,8,.95,.16,.44,ivory)
  if(!far) {
    // Forestay between the mast and the short staff at the stem.
    centre(deck,.81,.062,1.77,.12,varnish)
    centre(3.33,.79,.095,.15,.16,brass)
    for(let j=0;j<44;j++)
      centre(3.23+j*.17,.89+j*.127,.026,.196,.152,iron)
    for(let j=0;j<13;j++) centre(upper,12.77+j*.44,2.95,.016,.026,varnish)
    for(const s of [-1,1]) {
      side(s,.82,8.39,6.43,.2,.29,.25,glow,.86)
      side(s,.91,9.92,6.4,.046,.74,.064,tar)
      for(let j=0;j<20;j++)
        side(s,j*.108,10.68-(j+1)*.177,6.51+j*.072,.14,.204,.096,iron)
    }
    centre(8.93,6.36,.2,.36,.19,brass)
    centre(8.82,6.29,.29,.11,.33,brass)
    centre(8.73,6.35,.052,.09,.11,iron)
    // Signal flags suspended from the starboard yardarm.
    for(let k=0;k<3;k++) {
      b(1.33,9.79-k*.72,6.39,.047,.73,.11,varnish)
      for(let j=0;j<3;j++)
        b(1.32,10.03-k*.72-j*.06,6.49+j*.36,.08,.51,.36,[red,ivory,blue][(k+j)%3])
    }
  }

  // Two life rafts sit in their cradles beside the funnel. The webbing
  // wraps around the rounded ends, clear of the passenger seats.
  for(const s of [-1,1]) {
    side(s,2.02,upper,9.1,.78,.28,2.83,iron)
    side(s,1.94,4.8,9.27,.94,.76,2.49,ivory)
    if(far) continue
    side(s,1.99,4.87,9.15,.84,.62,2.73,cream)
    side(s,2.09,4.97,9.05,.64,.42,2.93,ivory)
    side(s,2.01,5.56,9.4,.8,.09,2.21,cream)
    for(const z of [9.58,11.31]) {
      side(s,1.91,4.78,z,1,.92,.13,blue)
      side(s,2.91,4.98,z-.04,.055,.23,.21,brass)
    }
    side(s,2.88,5.09,9.96,.07,.17,1.03,vermilion)
  }

  // Exposed passenger benches, their wooden slats facing the bridge.
  for(const s of [-1,1]) for(let j=0;j<5;j++) {
    const z=13+j*1.16
    for(const x of [.67,2.4]) side(s,x,upper,z,.11,.46,.39,iron)
    side(s,.55,upper+.46,z-.05,2.09,.11,.51,teak)
    side(s,.55,upper+.57,z+.4,2.09,.41,.09,varnish)
    if(far) continue
    for(const x of [.67,2.4]) side(s,x,upper+.57,z+.32,.1,.16,.23,iron)
    side(s,.55,upper+.71,z+.36,2.09,.05,.04,teak)
    side(s,.55,upper+.98,z+.37,2.09,.08,.13,teak)
  }
  for(const s of [-1,1]) {
    side(s,.9,5.49,18.64,2.34,.09,.1,varnish)
    for(const x of [.9,1.96,3.13]) side(s,x,upper,18.65,.074,.97,.074,ivory)
  }

  // Companionway, projecting stairs and curved bulwarks on the lower deck.
  const steps=far?6:14
  for(let j=0;j<steps;j++) {
    const y=upper-2.96*(j+1)/steps
    b(-.84,y,18.84+2.56*j/steps,1.68,2.96/steps,2.56/steps+.022,teak)
    if(!far) for(const s of [-1,1]) {
      side(s,.77,y+.96,18.84+2.56*j/steps,.069,.29,2.56/steps+.016,ivory)
      if(j%3===0) side(s,.77,y+.12,18.84+2.56*j/steps,.062,.84,.062,cream)
    }
  }
  for(const s of [-1,1]) {
    const ends = far?4:9
    for(let j=0;j<ends;j++) {
      const t=j/ends, z=18.21+t*3.64
      const x=3.12*Math.sqrt(1-.84*t*t)
      const next=3.12*Math.sqrt(1-.84*((j+1)/ends)**2)
      side(s,next-.06,2.51,z,x-next+.13,.09,3.64/ends,ivory)
      if(j%2===0) side(s,next-.03,deck,z,.072,.95,.09,cream)
    }
    for(const z of [3.59,19.74]) {
      side(s,1.77,deck,z,.32,.6,.35,tar)
      side(s,1.68,2.16,z-.04,.5,.12,.43,iron)
    }
    if(far) continue
    // Glazing on the ends of the lower saloon.
    for(const z of [5.2,18.2]) for(const x of [.19,1.29]) {
      side(s,x,2.37,z,.89,1.46,.07,pane)
      side(s,x+.4,2.37,z,.07,1.46,.11,cream)
    }
    for(let j=0;j<8;j++) {
      const x=2.62*forward((j+.25)/8), to=2.62*forward(Math.min(1,(j+1.25)/8))
      side(s,x,2.61,.91+j*.567,to-x+.069,.083,.569,cream)
      side(s,x,deck,.91+j*.567,.055,1.05,.061,ivory)
    }
  }
  centre(2.51,21.82,1.34,.09,.09,ivory)
  for(const x of [-1.17,1.11]) b(x,deck,21.78,.06,.95,.1,ivory)
  centre(deck,20.65,.085,3.15,.17,varnish)
  for(let j=0;j<4;j++) {
    const z=20.82+j*.283
    b(-.066,3.66-.068*j,z,.13,.86,.283,red)
    b(-.09,4.02-.068*j,z,.18,.14,.283,ivory)
  }
  b(-.1,3.57,21.12,.2,.88,.14,ivory)
}
