// One signed distance field per visible body. The nearest cell owns the
// markings, while only the combined surface gets a rim and a cast shadow.
// Storage is reused between organisms, including in the inspector.
export const reach = r=>2.16*r+3

export class Membrane {
  constructor(w,h) {
    this.w = w
    this.h = h
    this.field = new Float32Array(w*h)
    this.nearest = new Float32Array(w*h)
    this.coverage = new Float32Array(w*h)
    this.owner = new Uint8Array(w*h)
  }

  build(poses,coat,angle,cohesion=1) {
    const {w,h,field,nearest,owner,coverage} = this
    this.coat = coat
    this.angle = angle
    let left=w, top=h, right=0, bottom=0, sum=0
    for (const q of poses) {
      const {cx,cy,r} = q
      sum += r
      const span = reach(r)
      left = Math.min(left,Math.floor(cx-span))
      top = Math.min(top,Math.floor(cy-span))
      right = Math.max(right,Math.ceil(cx+span))
      bottom = Math.max(bottom,Math.ceil(cy+span))
    }
    const mean = sum/poses.length
    this.radius = mean*Math.min(1.65,1.12+.08*poses.length)
    left = Math.max(0,left)
    top = Math.max(0,top)
    right = Math.min(w-1,right)
    bottom = Math.min(h-1,bottom)
    if (left>right || top>bottom) return
    for (let y=top;y<=bottom;y++) {
      owner.fill(255,y*w+left,y*w+right+1)
    }
    for (let i=0;i<poses.length;i++) {
      const {cx,cy,r,motion:{axis,stretch}} = poses[i]
      const amount=poses[i].p.shares[coat.accent]??0
      const span = reach(r)
      // Use one blend width across a lobe. Switching widths whenever a
      // different neighbour becomes nearest leaves creases in the light.
      const k = Math.min(1.67*r,1.52*mean)*cohesion
      const cos = Math.cos(axis), sin = Math.sin(axis)
      const y0 = Math.max(top,Math.ceil(cy-span)), y1 = Math.min(bottom,Math.floor(cy+span))
      for (let y=y0; y<=y1; y++) {
        const v = y-cy
        const extent = Math.sqrt(span*span-v*v)
        const x0 = Math.max(left,Math.ceil(cx-extent)), x1 = Math.min(right,Math.floor(cx+extent))
        let n = y*w+x0
        for (let x=x0; x<=x1; x++,n++) {
          const u = x-cx
          let d
          if (stretch===1) d = Math.sqrt(u*u+v*v)-r
          else d = Math.sqrt(((u*cos+v*sin)/stretch)**2+((v*cos-u*sin)*stretch)**2)-r
          const previous = owner[n]
          if (previous===255) {
            coverage[n] = amount
            field[n] = nearest[n] = d
            owner[n] = i
            continue
          }
          // A polynomial smooth minimum rounds the join without inflating
          // the far side of the body or connecting unrelated neighbours.
          // Interpolate the influence of the two lobes, never their RGB
          // values. A single contour then separates two flat pigments.
          const t = Math.max(0,Math.min(1,.5+.5*(field[n]-d)/k))
          coverage[n] += t*(amount-coverage[n])
          field[n] += t*(d-field[n])-k*t*(1-t)
          if (d<nearest[n]) {
            nearest[n] = d
            owner[n] = i
          }
        }
      }
    }
  }
}
