// All timings are in simulated seconds. The snap happens within the same
// 250 ms physics step as the contact, even at quarter speed.
export const SNAP = .17
export function leafLoss(p,time) {
  return p.hit && time<p.hit.at+SNAP ? p.hit.priorLoss : p.loss
}
export const smooth = (start, end, t) => {
  const u = Math.max(0, Math.min(1, (t-start)/(end-start)))
  return u*u*(3-2*u)
}

export function pose(p, angle, time, phase, reduced = false, secondary = false) {
  let axis = angle + p.facing
  const breath = reduced ? 0 : Math.sin(phase)
  const idle = p.j ? .315+.111*smooth(.1,.34,p.shares[3])+.036*breath : p.m && !secondary ? .243+.045*breath : 0
  let upper = idle*.96, lower = idle*1.04
  let lunge = 0, stretch = 1, kick = 0, flash = 0
  let morsel = 0, wound = 0, drawFood = 0, pullFood = 0
  const age = p.strike ? time - p.strike.at : Infinity
  const meal = p.snack ? time - p.snack.at : Infinity
  const biting = age >= 0 && age < .7 && (age <= meal || age < .37)
  if (biting) {
    const turn = smooth(0,.112,age) - smooth(.345,.7,age)
    axis += (p.strike.aim-axis)*turn
    // Open wide, drive the head into the target, then draw back with
    // a piece held between the teeth. Only open again after swallowing.
    const lift = smooth(0,.094,age)
    const hinge = smooth(.012,.116,age)
    const shut = smooth(.106,SNAP,age)
    const release = smooth(.28,.413,age)
    const rebound = release - smooth(.413,.604,age)
    upper += (.684-upper)*lift + (.08-.684)*shut + (upper-.08)*release + .222*rebound
    lower += (.821-lower)*hinge + (.104-.821)*smooth(.12,SNAP,age) + (lower-.104)*release + .237*rebound
    if (!reduced) {
      const windup = smooth(0,.07,age) - smooth(.07,.135,age)
      const thrust = smooth(.065,.15,age) - smooth(.163,.30,age)
      const recoil = smooth(.185,.319,age) - smooth(.319,.555,age)
      lunge = -.07*windup + .36*thrust - .21*recoil
      stretch += -.042*windup + .043*thrust - .048*recoil
      morsel = smooth(.138,SNAP,age) - smooth(.261,.38,age)
    }
  } else if (meal >= 0 && meal < .51) {
    const reach = smooth(0,.09,meal)
    const close = smooth(.087,SNAP,meal)
    const open = smooth(.237,.405,meal)
    const width = p.snack.dead ? .61 : .39
    axis += (p.snack.aim-axis)*(reach-smooth(.242,.51,meal))
    upper += (width-upper)*reach - width*close + upper*open
    lower += (width-lower)*reach - width*close + lower*open
    if (!reduced) {
      lunge = .079*(reach - smooth(.12,.25,meal))
      stretch += .055*(reach-close) - .036*(close-open)
      drawFood = 1-smooth(.064,SNAP,meal)
      pullFood = smooth(0,SNAP,meal)
    }
  }
  if (p.hit && !reduced) {
    const t = time - p.hit.at - SNAP
    if (t >= 0 && t < 2.45) {
      flash = 1-smooth(.012,.126,t)
      kick = .116*(smooth(0,.075,t) - smooth(.075,.31,t))
      kick -= .023*(smooth(.19,.29,t) - smooth(.29,.39,t))
      wound = (1-smooth(.55,2.45,t))*Math.min(1,p.hit.size/p.r)*(1-p.hit.blocked)
    }
  }
  // The cut persists while the cell is missing tissue, including after
  // import when the short-lived impact animation is no longer available.
  const loss = leafLoss(p,time)
  let scarAngle = wound ? angle + p.hit.wound : 0
  if (loss) {
    wound = 2.25*Math.sqrt(loss*p.shares[1])
    scarAngle = angle+(p.hit && time<p.hit.at+SNAP ? p.hit.priorScar : p.scar)
  }
  return {
    axis, mount:angle+p.facing, upper, lower, stretch, flash, morsel, drawFood, pullFood,
    feeding:biting || (meal>=0 && meal<.51),
    wound, scarAngle, growing: !!(loss && p.light),
    dx: lunge*Math.cos(axis) + (kick ? kick*Math.cos(p.hit.direction) : 0),
    dy: lunge*Math.sin(axis) + (kick ? kick*Math.sin(p.hit.direction) : 0),
  }
}
