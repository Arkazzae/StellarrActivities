// Work in the body's frame. Pressure moves the tissue, while translation
// and rotation of the centre of mass still belong to the whole animal.
function center(parts,mass) {
  let x=0, y=0
  for (const p of parts) {
    x += p.x*p.r*p.r
    y += p.y*p.r*p.r
  }
  for (const p of parts) {
    p.x -= x/mass
    p.y -= y/mass
  }
}

// Position constraints distribute the correction by inverse cell mass.
function separate(p,q,min,max=Infinity) {
  const dx=q.x-p.x, dy=q.y-p.y, d2=dx*dx+dy*dy
  if (d2>=min*min && d2<=max*max) return
  const d=Math.sqrt(d2)
  const amount = d ? (d-(d<min ? min : max))/d : 0
  const share = q.r*q.r/(p.r*p.r+q.r*q.r)
  const x = d ? dx*amount : min, y = dy*amount
  p.x += x*share
  p.y += y*share
  q.x -= x*(1-share)
  q.y -= y*(1-share)
}

// Let surface tension pull stray lobes into a tapered resting shape.
// The long axis comes from the actual layout, oriented towards propulsion.
export function form(parts,mass,fx,fy) {
  let xx=0,xy=0,yy=0
  for (const p of parts) {
    xx += p.x*p.x*p.r*p.r
    xy += p.x*p.y*p.r*p.r
    yy += p.y*p.y*p.r*p.r
  }
  const angle = .5*Math.atan2(2*xy,xx-yy)
  let c=Math.cos(angle), s=Math.sin(angle)
  if (c*fx+s*fy<0) { c=-c; s=-s }
  const size=Math.sqrt(mass/parts.length)
  const pairs=[]
  for (const [i,p] of parts.entries()) {
    const u=p.x*c+p.y*s
    p.y = p.y*c-p.x*s
    p.x = u
    for (let j=0;j<i;j++) pairs.push({p,q:parts[j]})
  }
  if (parts.length>2) {
    for (let k=0;k<18;k++) {
      for (const p of parts) {
        p.x *= .975
        p.y *= .89+.058*Math.tanh(p.x/size)
      }
      for (const {p,q} of pairs) {
        const u=(p.x-q.x)**2, v=(p.y-q.y)**2
        const gap=.705+.15*u/(u+v+1e-12)
        separate(p,q,gap*(p.r+q.r))
      }
      center(parts,mass)
    }
  }
  for (const p of parts) {
    const u=p.x, v=p.y
    p.x=p.prevX=u*c-v*s
    p.y=p.prevY=u*s+v*c
    p.vx=p.vy=p.prevVx=p.prevVy=p.pressX=p.pressY=0
  }
  // A broad swimmer may propel itself across its long axis. Its two
  // flanks move in phase, instead of treating one flank as the tail.
  const thrust=Math.hypot(fx,fy)
  if (thrust>1e-6) { c=fx/thrust; s=fy/thrust }
  let front=0, back=0
  for (const p of parts) {
    p.u=p.x*c+p.y*s
    p.v=p.y*c-p.x*s
    front=Math.max(front,p.u)
    back=Math.min(back,p.u)
  }
  for (const pair of pairs) {
    const {p,q}=pair
    const d=Math.hypot(p.x-q.x,p.y-q.y)
    // Keep neighbours joined under load, including the narrow neck of
    // a two-cell swimmer. Distant pairs only need an exclusion radius.
    pair.max = d<1.04*(p.r+q.r) ? Math.min(d*1.21,.99*(p.r+q.r)) : Infinity
    pair.min = .58*(p.r+q.r)
  }
  for (const p of parts) p.rear=.5+(.5*(front+back)-p.u)/Math.max(size,front-back)
  return {c,s,size,pairs}
}

export function measure(body) {
  body.radius=body.twist=0
  for (const p of body.active) {
    body.radius = Math.max(body.radius,Math.hypot(p.x,p.y)+p.r)
    body.twist += p.t*p.r*p.r*(p.x*Math.sin(p.direction)-p.y*Math.cos(p.direction))
  }
}

// One damped spring step at the fixed 4 Hz physics rate. A contraction
// travels from front to rear. Cross-sections rotate with the bend, and
// lengthening along one axis narrows the other to preserve area.
export function flex(o,time) {
  const b=o.body, {c,s,size,pairs}=b.shape
  const effort = b.motor ? Math.min(1,Math.abs(o.speed)*.26+o.mind.push*.38) : 0
  const beat = time*(2.15+1.4*Math.sqrt(b.motor/b.mass))+o.id*2.39
  const turn = Math.tanh(o.spin*.86)
  const ca=Math.cos(o.pa), sa=Math.sin(o.pa)
  for (const p of b.active) {
    const t=p.rear, wave=beat-4.1*t
    const stretch=1+(.035+.068*effort)*Math.sin(beat-1.6*t)
    const amp=((b.motor ? .095 : 0)+.34*effort)*(.53+t)
    const bend=size*(amp*Math.sin(wave)+.91*turn*t*t)
    const slope=.32*amp*Math.cos(wave)-.23*turn*t
    const u=p.u*stretch-p.v*slope, v=p.v/stretch+bend
    const pushX=p.pressX*ca+p.pressY*sa
    const pushY=p.pressY*ca-p.pressX*sa
    const give=.46/(1+.85*p.armor+Math.hypot(pushX,pushY)/p.r)
    p.prevX=p.x
    p.prevY=p.y
    p.prevVx=p.vx
    p.prevVy=p.vy
    p.x += .33*p.vx+.67*(u*c-v*s-p.x)+give*pushX
    p.y += .33*p.vy+.67*(u*s+v*c-p.y)+give*pushY
    p.pressX=p.pressY=0
  }
  for (let k=0;k<2;k++) for (const {p,q,min,max} of pairs) separate(p,q,min,max)
  // Squeezing a neighbouring pair can reopen a link we already solved.
  for (const {p,q,max} of pairs) {
    if (max!==Infinity && (q.x-p.x)**2+(q.y-p.y)**2 >= (p.r+q.r)**2) separate(p,q,0,max)
  }
  center(b.active,b.mass)
  for (const p of b.active) {
    p.vx=p.x-p.prevX
    p.vy=p.y-p.prevY
  }
  measure(b)
}

// Cubic interpolation keeps velocity continuous at the 4 Hz physics
// boundary and matches the actual contact points at both ends.
function cubic(start,end,velocity,t) {
  const d=end-start
  return start+d*t+(velocity-d)*t*(1-t)**2
}
export function localX(p,alpha) {
  return p.prevX===undefined ? p.x : cubic(p.prevX,p.x,p.prevVx,alpha)
}
export function localY(p,alpha) {
  return p.prevY===undefined ? p.y : cubic(p.prevY,p.y,p.prevVy,alpha)
}
